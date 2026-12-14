import {
  Controller,
  Get,
  INestApplication,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import { RequirePermissions } from './decorators/require-permissions.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { TokenService } from './token.service';

/** Routes factices servant uniquement à tester les gardes. */
@Controller('demo')
class DemoController {
  @Public()
  @Get('open')
  open() {
    return { ok: true };
  }

  @Get('connected')
  connected() {
    return { ok: true };
  }

  @RequirePermissions('reservation:read')
  @Get('reservations')
  reservations() {
    return { ok: true };
  }

  @RequirePermissions('user:manage')
  @Post('users')
  users() {
    return { ok: true };
  }
}

type Row = { isActive: boolean; permissions: string[] };

describe('Gardes d’authentification (HTTP)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  const users = new Map<number, Row>();

  const prisma = {
    user: {
      findUnique: jest.fn(({ where }: { where: { id: number } }) => {
        const row = users.get(where.id);
        if (!row) return Promise.resolve(null);
        return Promise.resolve({
          id: where.id,
          email: `u${where.id}@x.com`,
          firstName: 'A',
          lastName: 'B',
          branchId: null,
          isActive: row.isActive,
          role: {
            name: 'TEST',
            permissions: row.permissions.map((code) => ({
              permission: { code },
            })),
          },
        });
      }),
    },
  };

  const tokenFor = (id: number, options?: { expiresIn: number }) =>
    jwt.signAsync({ sub: String(id) }, options);

  beforeAll(async () => {
    users.set(1, { isActive: true, permissions: ['reservation:read'] }); // réceptionniste
    users.set(2, {
      isActive: true,
      permissions: ['reservation:read', 'user:manage'],
    }); // admin
    users.set(3, { isActive: false, permissions: ['user:manage'] }); // compte désactivé

    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'x'.repeat(40),
          signOptions: { expiresIn: 900 },
        }),
      ],
      controllers: [DemoController, AuthController],
      providers: [
        AuthService,
        TokenService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: { get: () => 900 },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();

  it('laisse passer une route @Public sans jeton', async () => {
    await request(server()).get('/demo/open').expect(200);
  });

  it('refuse (401) toute autre route sans jeton : sécurité par défaut', async () => {
    await request(server()).get('/demo/connected').expect(401);
  });

  it('refuse (401) un jeton falsifié', async () => {
    await request(server())
      .get('/demo/connected')
      .set('Authorization', 'Bearer abc.def.ghi')
      .expect(401);
  });

  it('refuse (401) un jeton signé avec une autre clé', async () => {
    const forged = await new JwtService({ secret: 'y'.repeat(40) }).signAsync({
      sub: '2',
    });
    await request(server())
      .get('/demo/connected')
      .set('Authorization', `Bearer ${forged}`)
      .expect(401);
  });

  it('refuse (401) un jeton expiré', async () => {
    const expired = await tokenFor(1, { expiresIn: -10 });
    await request(server())
      .get('/demo/connected')
      .set('Authorization', `Bearer ${expired}`)
      .expect(401);
  });

  it('refuse (401) un compte désactivé même avec un jeton encore valide', async () => {
    const token = await tokenFor(3);
    await request(server())
      .get('/demo/connected')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('accepte (200) un utilisateur connecté', async () => {
    const token = await tokenFor(1);
    await request(server())
      .get('/demo/connected')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('accepte (200) quand la permission requise est présente', async () => {
    const token = await tokenFor(1);
    await request(server())
      .get('/demo/reservations')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('refuse (403) quand la permission manque', async () => {
    const token = await tokenFor(1);
    await request(server())
      .post('/demo/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('accepte (201) l’administrateur sur une route réservée', async () => {
    const token = await tokenFor(2);
    await request(server())
      .post('/demo/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
  });

  it('GET /auth/me renvoie l’utilisateur et ses permissions', async () => {
    const token = await tokenFor(2);
    const res = await request(server())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toMatchObject({
      id: 2,
      role: 'TEST',
      permissions: ['reservation:read', 'user:manage'],
    });
  });

  it('POST /auth/login rejette un corps invalide (400) avant tout accès à la base', async () => {
    await request(server())
      .post('/auth/login')
      .send({ email: 'pas-un-email', password: 'x' })
      .expect(400);
    await request(server())
      .post('/auth/login')
      .send({ email: 'a@b.com', password: 'x', admin: true })
      .expect(400);
  });
});
