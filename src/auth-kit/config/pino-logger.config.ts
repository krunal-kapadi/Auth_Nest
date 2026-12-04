import type { IncomingMessage } from 'node:http';
import type { Params } from 'nestjs-pino';

export const PINO_REDACT_PATHS: string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passwordHash',
  '*.otp',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.accessSecret',
  '*.refreshSecret',
  '*.pepper',
];

export function createPinoParams(level = 'info'): Params {
  return {
    pinoHttp: {
      level,
      redact: {
        paths: PINO_REDACT_PATHS,
        censor: '[REDACTED]',
      },
      genReqId: (req: IncomingMessage): string => {
        const reqWithId = req as IncomingMessage & { id?: unknown };
        if (typeof reqWithId.id === 'string' && reqWithId.id.length > 0) {
          return reqWithId.id;
        }
        const header = req.headers['x-request-id'];
        return typeof header === 'string' && header.length > 0 ? header : 'unknown';
      },
    },
  };
}
