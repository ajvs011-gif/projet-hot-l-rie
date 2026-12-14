import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PrismaService } from './prisma/prisma.service';

/**
 * Démarre l'application COMPLÈTE (vrais modules, vrais gardes, dans l'ordre réel),
 * seule la base de données est remplacée par un faux.
 */
describe('Application complète', () => {
  let app: INestApplication;
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]),
    user: { findUnique: jest.fn().mockResolvedValue(null) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = 'mysql://u:p@localhost:3307/test';
    process.env.JWT_ACCESS_SECRET = 'x'.repeat(40);

    // Import dynamique : la configuration est lue à l'import d'AppModule, donc les
    // variables d'environnement ci-dessus doivent exister AVANT.
    const { AppModule } = await import('./app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    delete process.env.DATABASE_URL;
    delete process.env.JWT_ACCESS_SECRET;
  });

  it('GET /health est public', async () => {
    await request(app.getHttpServer()).get('/health').expect(200);
  });

  it('GET /auth/me exige une connexion', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('bloque (429) après 5 tentatives de connexion par minute', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'pirate@x.com', password: 'essai' });

    for (let i = 0; i < 5; i++) {
      await attempt().expect(401);
    }
    await attempt().expect(429);
  });
});
