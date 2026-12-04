import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

export interface AuthKitHttpSecurityOptions {
  trustProxy?: boolean | number | string;
  corsOrigins?: string | string[] | boolean;
}

export function applyAuthKitSecurity(
  app: INestApplication,
  security: AuthKitHttpSecurityOptions = {},
): void {
  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance() as {
    set?: (key: string, val: unknown) => void;
  };

  if (security.trustProxy !== undefined && typeof instance.set === 'function') {
    instance.set('trust proxy', security.trustProxy);
  }

  app.use(helmet());

  if (security.corsOrigins !== undefined) {
    app.enableCors({
      origin: security.corsOrigins,
      credentials: true,
      methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Request-Id'],
    });
  }
}
