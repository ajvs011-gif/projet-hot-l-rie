import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import type { Env } from '../config/env';
import type { JwtPayload } from './auth.types';

/**
 * Fabrique et vérifie les deux jetons :
 *  - jeton d'accès : un JWT signé, très court (15 min), envoyé à chaque requête ;
 *  - jeton de renouvellement : une valeur aléatoire opaque, longue durée, stockée
 *    en base sous forme d'empreinte, ce qui permet de la révoquer.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true });
  }

  signAccessToken(userId: number): Promise<string> {
    const payload: JwtPayload = { sub: String(userId) };
    return this.jwt.signAsync(payload);
  }

  verifyAccessToken(token: string): Promise<JwtPayload> {
    return this.jwt.verifyAsync<JwtPayload>(token);
  }

  generateRefreshToken(): { token: string; hash: string; expiresAt: Date } {
    const token = randomBytes(48).toString('base64url');
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return { token, hash: this.hashRefreshToken(token), expiresAt };
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
