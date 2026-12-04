import type { INestApplication } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import {
  createBullBoardBasicAuthMiddleware,
  setupAuthKitBullBoard,
} from './bull-board.helper';

describe('BullBoardHelper', () => {
  it('returns false when disabled', async () => {
    const app = {} as INestApplication;
    await expect(setupAuthKitBullBoard(app, { enabled: false })).resolves.toBe(false);
  });

  it('refuses to start in production without authentication', async () => {
    const app = {
      get: jest.fn((token: unknown) => {
        if (token === AUTH_KIT_OPTIONS) {
          return { nodeEnv: 'production' };
        }
        return null;
      }),
    } as unknown as INestApplication;

    await expect(setupAuthKitBullBoard(app, { enabled: true })).rejects.toThrow(
      /without authentication/,
    );
  });

  it('enforces basic auth middleware with timing-safe comparison', () => {
    const mw = createBullBoardBasicAuthMiddleware('admin', 'secret');
    const next = jest.fn();
    const res = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    } as unknown as Response;

    mw({ headers: {} } as Request, res, next);
    expect(next).not.toHaveBeenCalled();

    const validHeader = `Basic ${Buffer.from('admin:secret').toString('base64')}`;
    mw({ headers: { authorization: validHeader } } as Request, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
