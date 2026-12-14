import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthedRequest, AuthenticatedUser } from '../auth.types';

/** Récupère l'utilisateur connecté dans un contrôleur : `@CurrentUser() user`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<AuthedRequest>()
      .user as AuthenticatedUser,
);
