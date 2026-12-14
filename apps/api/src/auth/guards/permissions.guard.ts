import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthedRequest } from '../auth.types';
import { PERMISSIONS_KEY } from '../decorators/require-permissions.decorator';

/**
 * Garde GLOBAL, exécuté APRÈS JwtAuthGuard.
 * Si la route déclare @RequirePermissions(...), l'utilisateur doit les avoir toutes.
 * 401 = « on ne sait pas qui vous êtes » ; 403 = « on sait qui vous êtes, mais c'est interdit ».
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) {
      return true;
    }

    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user || !required.every((code) => user.permissions.includes(code))) {
      throw new ForbiddenException('Permission insuffisante');
    }
    return true;
  }
}
