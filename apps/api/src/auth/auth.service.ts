import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser, LoginResult, RequestMeta } from './auth.types';
import { TokenService } from './token.service';

/** Coût de calcul du hachage : 12 est le même que celui utilisé par le seed. */
const BCRYPT_ROUNDS = 12;

/**
 * Hachage factice (de même coût que les vrais) comparé quand l'e-mail n'existe pas.
 * Ainsi la réponse prend le même temps, qu'un compte existe ou non : un pirate
 * ne peut pas deviner quelles adresses sont des comptes valides.
 */
const DUMMY_HASH =
  '$2a$12$D.CSuHi7tP9Mha9mEkPQ6OLGIAqoiIk8xIEbyl8vSZHLHr2suXEw6';

const INVALID_CREDENTIALS = 'Identifiants invalides';

/** Ce qu'il faut charger pour connaître un utilisateur, son rôle et ses permissions. */
const authUserInclude = {
  role: {
    include: {
      permissions: { include: { permission: { select: { code: true } } } },
    },
  },
} satisfies Prisma.UserInclude;

type UserWithAuth = Prisma.UserGetPayload<{ include: typeof authUserInclude }>;

export function toAuthenticatedUser(user: UserWithAuth): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    branchId: user.branchId,
    role: user.role.name,
    permissions: user.role.permissions.map((rp) => rp.permission.code).sort(),
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  /** Connexion : vérifie l'e-mail et le mot de passe, puis délivre les deux jetons. */
  async login(
    email: string,
    password: string,
    meta: RequestMeta,
  ): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: authUserInclude,
    });

    // On compare TOUJOURS un mot de passe, même si le compte n'existe pas (voir DUMMY_HASH).
    const passwordMatches = await bcrypt.compare(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    if (!user || !passwordMatches || !user.isActive) {
      await this.audit('LOGIN_FAILED', user?.id ?? null, meta, { email });
      // Même message dans tous les cas : on ne révèle pas pourquoi.
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await this.audit('LOGIN', user.id, meta);

    return this.issueTokens(user, meta);
  }

  /**
   * Renouvellement : échange un jeton de renouvellement contre une nouvelle paire.
   * Chaque jeton ne sert QU'UNE FOIS (rotation). Si un jeton déjà utilisé revient,
   * c'est probablement qu'il a été volé : on coupe toutes les sessions de l'utilisateur.
   */
  async refresh(refreshToken: string, meta: RequestMeta): Promise<LoginResult> {
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.tokens.hashRefreshToken(refreshToken) },
      include: { user: { include: authUserInclude } },
    });

    if (!record) {
      throw new UnauthorizedException('Session invalide');
    }

    if (record.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit('REFRESH_TOKEN_REUSE', record.userId, meta);
      throw new UnauthorizedException('Session invalide');
    }

    if (record.expiresAt <= new Date() || !record.user.isActive) {
      throw new UnauthorizedException('Session expirée');
    }

    // Révocation "conditionnelle" : si deux requêtes arrivent en même temps avec le
    // même jeton, une seule passe (count = 1), l'autre est refusée.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: record.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      throw new UnauthorizedException('Session invalide');
    }

    return this.issueTokens(record.user, meta);
  }

  /** Déconnexion : invalide le jeton de renouvellement (sans erreur s'il est inconnu). */
  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: this.tokens.hashRefreshToken(refreshToken),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  /** Changement de mot de passe : coupe aussi toutes les sessions ouvertes. */
  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Mot de passe actuel incorrect');
    }
    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'Le nouveau mot de passe doit être différent de l’ancien',
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    // Les deux opérations réussissent ensemble ou échouent ensemble.
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit('PASSWORD_CHANGED', userId, meta);
  }

  /** Utilisé à chaque requête par le garde : recharge l'utilisateur et ses permissions. */
  async getAuthenticatedUser(id: number): Promise<AuthenticatedUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: authUserInclude,
    });
    if (!user || !user.isActive) {
      return null;
    }
    return toAuthenticatedUser(user);
  }

  private async issueTokens(
    user: UserWithAuth,
    meta: RequestMeta,
  ): Promise<LoginResult> {
    const refresh = this.tokens.generateRefreshToken();
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refresh.hash,
        expiresAt: refresh.expiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent?.slice(0, 255),
      },
    });

    return {
      accessToken: await this.tokens.signAccessToken(user.id),
      refreshToken: refresh.token,
      expiresIn: this.tokens.accessTtlSeconds,
      tokenType: 'Bearer',
      user: toAuthenticatedUser(user),
    };
  }

  /** Journal d'audit : un échec d'écriture ne doit jamais bloquer la connexion. */
  private async audit(
    action: string,
    userId: number | null,
    meta: RequestMeta,
    metadata?: Prisma.InputJsonValue,
  ): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId,
          action,
          entity: 'User',
          entityId: userId,
          ipAddress: meta.ipAddress,
          metadata,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Écriture du journal d'audit impossible (${action}) : ${String(error)}`,
      );
    }
  }
}
