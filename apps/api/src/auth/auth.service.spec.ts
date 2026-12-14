import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';

const PASSWORD = 'Secret-1234';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4); // coût réduit : tests rapides
const META = { ipAddress: '127.0.0.1', userAgent: 'jest' };

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    email: 'admin@hotelpavillon.com',
    passwordHash: PASSWORD_HASH,
    firstName: 'Admin',
    lastName: 'Test',
    isActive: true,
    branchId: null,
    roleId: 1,
    role: {
      name: 'ADMIN',
      permissions: [
        { permission: { code: 'user:manage' } },
        { permission: { code: 'reservation:read' } },
      ],
    },
    ...overrides,
  };
}

describe('AuthService', () => {
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    ),
  };
  const jwt = new JwtService({
    secret: 'x'.repeat(40),
    signOptions: { expiresIn: 900 },
  });
  const config = {
    get: (key: string) =>
      ({ JWT_ACCESS_TTL_SECONDS: 900, REFRESH_TOKEN_TTL_DAYS: 7 })[key],
  } as unknown as ConfigService<never, true>;
  const tokens = new TokenService(jwt, config);
  let service: AuthService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((operations: Promise<unknown>[]) =>
      Promise.all(operations),
    );
    prisma.auditLog.create.mockResolvedValue({});
    prisma.refreshToken.create.mockResolvedValue({});
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    prisma.user.update.mockResolvedValue({});
    service = new AuthService(prisma as unknown as PrismaService, tokens);
  });

  describe('login', () => {
    it('connecte un utilisateur valide et délivre deux jetons', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());

      const result = await service.login(
        'admin@hotelpavillon.com',
        PASSWORD,
        META,
      );

      expect(result.tokenType).toBe('Bearer');
      expect(result.expiresIn).toBe(900);
      expect(result.user).toMatchObject({ id: 1, role: 'ADMIN' });
      expect(result.user.permissions).toEqual([
        'reservation:read',
        'user:manage',
      ]);
      expect(await tokens.verifyAccessToken(result.accessToken)).toMatchObject({
        sub: '1',
      });
      expect(prisma.user.update).toHaveBeenCalled(); // lastLoginAt
    });

    it('ne stocke jamais le jeton de renouvellement en clair', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());

      const result = await service.login(
        'admin@hotelpavillon.com',
        PASSWORD,
        META,
      );

      const stored = prisma.refreshToken.create.mock.calls[0][0].data;
      expect(stored.tokenHash).toHaveLength(64); // SHA-256 en hexadécimal
      expect(stored.tokenHash).not.toBe(result.refreshToken);
      expect(stored.tokenHash).toBe(
        tokens.hashRefreshToken(result.refreshToken),
      );
    });

    it('refuse un mauvais mot de passe et le note dans le journal', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());

      await expect(
        service.login('admin@hotelpavillon.com', 'faux', META),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
      expect(prisma.auditLog.create.mock.calls[0][0].data.action).toBe(
        'LOGIN_FAILED',
      );
    });

    it('donne le même message pour un e-mail inconnu et un mauvais mot de passe', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      const unknown = await service
        .login('inconnu@x.com', PASSWORD, META)
        .catch((e) => e);

      prisma.user.findUnique.mockResolvedValueOnce(makeUser());
      const wrong = await service
        .login('admin@hotelpavillon.com', 'faux', META)
        .catch((e) => e);

      expect(unknown).toBeInstanceOf(UnauthorizedException);
      expect(unknown.message).toBe(wrong.message);
    });

    it('refuse un compte désactivé même avec le bon mot de passe', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser({ isActive: false }));

      await expect(
        service.login('admin@hotelpavillon.com', PASSWORD, META),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('réussit même si le journal d’audit est en panne', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());
      prisma.auditLog.create.mockRejectedValue(new Error('base indisponible'));

      await expect(
        service.login('admin@hotelpavillon.com', PASSWORD, META),
      ).resolves.toBeDefined();
    });
  });

  describe('refresh', () => {
    const futureDate = () => new Date(Date.now() + 3_600_000);
    const record = (overrides: Record<string, unknown> = {}) => ({
      id: 10,
      userId: 1,
      revokedAt: null,
      expiresAt: futureDate(),
      user: makeUser(),
      ...overrides,
    });

    it('échange un jeton valide contre une nouvelle paire et révoque l’ancien', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(record());

      const result = await service.refresh('ancien-jeton', META);

      expect(result.refreshToken).not.toBe('ancien-jeton');
      const revoke = prisma.refreshToken.updateMany.mock.calls[0][0];
      expect(revoke.where).toEqual({ id: 10, revokedAt: null });
    });

    it('refuse un jeton inconnu', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(service.refresh('inconnu', META)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('refuse un jeton expiré', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(
        record({ expiresAt: new Date(Date.now() - 1000) }),
      );

      await expect(service.refresh('expire', META)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('refuse le compte désactivé depuis la création du jeton', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(
        record({ user: makeUser({ isActive: false }) }),
      );

      await expect(service.refresh('jeton', META)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('détecte la réutilisation d’un jeton et coupe toutes les sessions', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(
        record({ revokedAt: new Date() }),
      );

      await expect(service.refresh('deja-utilise', META)).rejects.toThrow(
        UnauthorizedException,
      );

      const revokeAll = prisma.refreshToken.updateMany.mock.calls[0][0];
      expect(revokeAll.where).toEqual({ userId: 1, revokedAt: null });
      expect(prisma.auditLog.create.mock.calls[0][0].data.action).toBe(
        'REFRESH_TOKEN_REUSE',
      );
    });

    it('refuse si une autre requête a déjà consommé le jeton (course simultanée)', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(record());
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.refresh('jeton', META)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('révoque le jeton de renouvellement', async () => {
      await service.logout('mon-jeton');

      const call = prisma.refreshToken.updateMany.mock.calls[0][0];
      expect(call.where.tokenHash).toBe(tokens.hashRefreshToken('mon-jeton'));
      expect(call.data.revokedAt).toBeInstanceOf(Date);
    });
  });

  describe('changePassword', () => {
    it('refuse si le mot de passe actuel est faux', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());

      await expect(
        service.changePassword(1, 'faux', 'Nouveau-Mdp-123', META),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuse un nouveau mot de passe identique à l’ancien', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());

      await expect(
        service.changePassword(1, PASSWORD, PASSWORD, META),
      ).rejects.toThrow(BadRequestException);
    });

    it('change le mot de passe (haché) et révoque toutes les sessions', async () => {
      prisma.user.findUnique.mockResolvedValue(makeUser());

      await service.changePassword(1, PASSWORD, 'Nouveau-Mdp-123', META);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      const newHash = prisma.user.update.mock.calls[0][0].data.passwordHash;
      expect(newHash).not.toBe('Nouveau-Mdp-123');
      expect(bcrypt.compareSync('Nouveau-Mdp-123', newHash)).toBe(true);
      expect(prisma.refreshToken.updateMany.mock.calls[0][0].where).toEqual({
        userId: 1,
        revokedAt: null,
      });
    });
  });

  describe('getAuthenticatedUser', () => {
    it('renvoie null pour un compte désactivé ou inexistant', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(
        makeUser({ isActive: false }),
      );
      expect(await service.getAuthenticatedUser(1)).toBeNull();

      prisma.user.findUnique.mockResolvedValueOnce(null);
      expect(await service.getAuthenticatedUser(99)).toBeNull();
    });
  });
});
