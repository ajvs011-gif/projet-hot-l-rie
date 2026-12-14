import { z } from 'zod';

/**
 * Toutes les variables d'environnement sont déclarées et validées ICI,
 * au démarrage. Si l'une manque ou est invalide, l'application refuse de
 * démarrer avec un message clair (fail fast) au lieu de planter plus tard.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z
    .string()
    .min(1, 'obligatoire')
    .startsWith('mysql://', 'doit commencer par mysql://'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  // Clé secrète qui signe les jetons de connexion : si elle fuit, n'importe qui peut
  // se faire passer pour n'importe quel utilisateur. Jamais dans Git, 32 caractères minimum.
  JWT_ACCESS_SECRET: z.string().min(32, 'obligatoire, 32 caractères minimum'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15 minutes
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().email().optional(),

  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_API_VERSION: z.string().optional(),
  WHATSAPP_TEMPLATE_NAME: z.string().optional(),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('fr'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join(' | ');
    throw new Error(`Configuration invalide -> ${details}`);
  }
  return result.data;
}
