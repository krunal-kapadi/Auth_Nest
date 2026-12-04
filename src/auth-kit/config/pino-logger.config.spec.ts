import pino from 'pino';
import { Writable } from 'node:stream';
import { createPinoParams, PINO_REDACT_PATHS } from './pino-logger.config';

describe('pino-logger.config', () => {
  it('redacts sensitive fields from logs', () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk.toString('utf8'));
        callback();
      },
    });

    const params = createPinoParams('info');
    const logger = pino(
      {
        level: 'info',
        redact: {
          paths: PINO_REDACT_PATHS,
          censor: '[REDACTED]',
        },
      },
      stream,
    );

    expect(params).toBeDefined();
    logger.info({
      user: {
        email: 'user@example.com',
        password: 'SuperSecretPassword!',
        otp: '123456',
        refreshToken: 'rt-secret-value',
      },
      req: {
        headers: {
          authorization: 'Bearer secret-jwt',
          cookie: 'ak_at=secret',
        },
      },
    });

    const output = chunks.join('');
    expect(output).not.toContain('SuperSecretPassword!');
    expect(output).not.toContain('123456');
    expect(output).not.toContain('rt-secret-value');
    expect(output).not.toContain('Bearer secret-jwt');
    expect(output).not.toContain('ak_at=secret');
    expect(output).toContain('[REDACTED]');
    expect(output).toContain('user@example.com');
  });
});
