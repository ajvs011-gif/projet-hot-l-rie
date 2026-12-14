const fs = require('node:fs');
const path = require('node:path');
require('reflect-metadata');

const { NestFactory } = require('@nestjs/core');
const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
const { AppModule } = require('../dist/app.module');
const { addResponseSchemas } = require('../dist/openapi/response-schemas');

async function exportOpenApi() {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');

  const config = new DocumentBuilder()
    .setTitle('Boutique Hotel Pavillon - API')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const document = addResponseSchemas(SwaggerModule.createDocument(app, config));
  const outputPath = path.resolve(__dirname, '../../../openapi');
  fs.writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  await app.close();
  process.stdout.write(`OpenAPI exporté dans ${outputPath}\n`);
}

exportOpenApi().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
