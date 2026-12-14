import type { Request } from 'express';

/** Contenu du jeton d'accès : volontairement minimal (juste l'identifiant). */
export interface JwtPayload {
  sub: string; // identifiant de l'utilisateur (la norme JWT impose un texte)
}

/** L'utilisateur connecté, tel que le voient les contrôleurs (rechargé à chaque requête). */
export interface AuthenticatedUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  branchId: number | null; // null = accès à toutes les branches
  role: string;
  permissions: string[];
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // durée de vie du jeton d'accès, en secondes
  tokenType: 'Bearer';
}

export interface LoginResult extends AuthTokens {
  user: AuthenticatedUser;
}
