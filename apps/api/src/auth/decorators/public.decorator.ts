import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Par défaut TOUTES les routes exigent une connexion.
 * @Public() est l'exception explicite (ex : la page de connexion).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
