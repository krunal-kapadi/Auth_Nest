import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import {
  applyAuthKitSecurity,
  AuthExceptionFilter,
  createAuthValidationPipe,
  I18nService,
  registerAuthKitSwagger,
  ResponseEnvelopeInterceptor,
  type ValidatedEnv,
} from '@myscope/nestjs-auth-kit';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  applyAuthKitSecurity(app, { trustProxy: 1 });

  app.useGlobalPipes(createAuthValidationPipe());
  app.useGlobalFilters(new AuthExceptionFilter(app.get(I18nService)));
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

  registerAuthKitSwagger(app, {
    title: 'Authentication Kit Example API',
    description: 'Reusable NestJS Authentication Kit',
    version: '1.0',
  });

  const config = app.get(ConfigService<ValidatedEnv, true>);
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
}

void bootstrap();
