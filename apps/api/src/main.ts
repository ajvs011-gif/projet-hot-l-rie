import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import type { Env } from './config/env';
import { addResponseSchemas } from './openapi/response-schemas';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // Sécurité : en-têtes HTTP protecteurs + CORS limité aux origines connues
  app.use(helmet());
  app.enableCors({
    origin: config.get('CORS_ORIGIN', { infer: true }).split(','),
    credentials: true,
  });

  // Toutes les routes sous /api/v1 (permet une future v2 sans casser le front)
  app.setGlobalPrefix('api/v1');

  // Validation automatique des données reçues : rejette tout champ inattendu
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Ferme proprement la connexion MySQL à l'arrêt
  app.enableShutdownHooks();

  // Documentation interactive de l'API (désactivée en production)
  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('Boutique Hotel Pavillon - API')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();
    const openApiDocument = addResponseSchemas(
      SwaggerModule.createDocument(app, doc),
    );
    SwaggerModule.setup('docs', app, openApiDocument);
  }

  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(
    `API prête : http://localhost:${port}/api/v1/health  (docs : /docs)`,
    'Bootstrap',
  );
}

void bootstrap();
