import { validateEnv } from './env';

describe('validateEnv', () => {
  const valid = {
    DATABASE_URL: 'mysql://u:p@localhost:3307/db',
    JWT_ACCESS_SECRET: 'x'.repeat(40),
  };

  it('applique les valeurs par défaut', () => {
    const env = validateEnv(valid);
    expect(env.PORT).toBe(3001);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGIN).toBe('http://localhost:3000');
  });

  it('convertit PORT en nombre', () => {
    expect(validateEnv({ ...valid, PORT: '4000' }).PORT).toBe(4000);
  });

  it('refuse un DATABASE_URL absent', () => {
    expect(() => validateEnv({ JWT_ACCESS_SECRET: 'x'.repeat(40) })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('refuse un secret JWT absent ou trop court', () => {
    const { DATABASE_URL } = valid;
    expect(() => validateEnv({ DATABASE_URL })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() =>
      validateEnv({ DATABASE_URL, JWT_ACCESS_SECRET: 'court' }),
    ).toThrow(/32/);
  });

  it('fixe les durées de session par défaut (15 min / 7 jours)', () => {
    const env = validateEnv(valid);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
  });

  it("refuse une URL qui n'est pas MySQL", () => {
    expect(() => validateEnv({ DATABASE_URL: 'postgres://x' })).toThrow(
      /mysql/,
    );
  });
});
