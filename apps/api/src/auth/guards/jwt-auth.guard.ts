import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from '../auth.service';
import type { AuthedRequest, JwtPayload } from '../auth.types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { TokenService } from '../token.service';

/**
 * Garde GLOBAL : s'exécute avant chaque route.
 * 1. Route marquée @Public() -> on laisse passer.
 * 2. Sinon : il faut un jeton valide ET un compte toujours actif.
 * L'utilisateur est rechargé depuis la base à chaque requête : désactiver un compte
 * ou retirer une permission prend effet immédiatement.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = this.extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedException('Authentification requise');
    }

    let payload: JwtPayload;
    try {
      payload = await this.tokens.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException('Jeton invalide ou expiré');
    }

    const userId = Number(payload.sub);
    const user = Number.isInteger(userId)
      ? await this.auth.getAuthenticatedUser(userId)
      : null;
    if (!user) {
      throw new UnauthorizedException('Compte introuvable ou désactivé');
    }

    request.user = user;
    return true;
  }

  private extractBearerToken(request: AuthedRequest): string | null {
    const header = request.headers.authorization;
    if (!header) {
      return null;
    }
    const [scheme, token] = header.split(' ');
    return scheme === 'Bearer' && token ? token : null;
  }
}
