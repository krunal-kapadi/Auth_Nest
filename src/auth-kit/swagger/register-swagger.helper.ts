import type { INestApplication, Type } from '@nestjs/common';
import { ApiExtraModels, DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AUTH_KIT_OPTIONS, AUTH_REGISTER_DTO } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { BaseRegisterDto } from '../auth/dto/register.dto';
import { ErrorResponseDto } from '../errors/error-response.dto';

export interface AuthKitSwaggerOptions {
  title?: string;
  description?: string;
  version?: string;
  path?: string;
}

export function registerAuthKitSwagger(
  app: INestApplication,
  swaggerOptions: AuthKitSwaggerOptions = {},
): OpenAPIObject | null {
  const options = app.get<ResolvedAuthKitOptions>(AUTH_KIT_OPTIONS);
  if (!options.swagger.enabled) {
    return null;
  }

  const registerDto = app.get<Type<BaseRegisterDto>>(AUTH_REGISTER_DTO);
  ApiExtraModels(registerDto, ErrorResponseDto);

  const builder = new DocumentBuilder()
    .setTitle(swaggerOptions.title ?? 'Authentication Kit API')
    .setDescription(swaggerOptions.description ?? 'Reusable NestJS Authentication Kit')
    .setVersion(swaggerOptions.version ?? '1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, builder, {
    extraModels: [registerDto, ErrorResponseDto],
  });

  const registerPath = document.paths['/v1/auth/register'] ?? document.paths['/auth/register'];
  const postOp = registerPath?.post;
  if (postOp?.requestBody && 'content' in postOp.requestBody) {
    const jsonContent = postOp.requestBody.content['application/json'];
    if (jsonContent) {
      jsonContent.schema = { $ref: `#/components/schemas/${registerDto.name}` };
    }
  }

  SwaggerModule.setup(swaggerOptions.path ?? 'docs', app, document);
  return document;
}
