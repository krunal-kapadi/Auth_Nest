import type { INestApplication } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { MailQueueService } from './mail-queue.service';

export interface BullBoardOptions {
  enabled?: boolean;
  path?: string;
  readOnly?: boolean;
  basicAuth?: {
    username: string;
    password: string;
  };
  authMiddleware?: RequestHandler;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function createBullBoardBasicAuthMiddleware(
  username: string,
  password: string,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Basic ')) {
      res.setHeader('WWW-Authenticate', 'Basic realm="BullBoard"');
      res.status(401).json({ statusCode: 401, message: 'Unauthorized' });
      return;
    }

    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    const providedUser = sep >= 0 ? decoded.slice(0, sep) : '';
    const providedPass = sep >= 0 ? decoded.slice(sep + 1) : '';

    if (!safeEqual(providedUser, username) || !safeEqual(providedPass, password)) {
      res.setHeader('WWW-Authenticate', 'Basic realm="BullBoard"');
      res.status(401).json({ statusCode: 401, message: 'Unauthorized' });
      return;
    }

    next();
  };
}

interface BullBoardModules {
  createBullBoard: (opts: { queues: unknown[]; serverAdapter: unknown }) => void;
  BullMQAdapter: new (queue: Queue, opts?: { readOnlyMode?: boolean }) => unknown;
  ExpressAdapter: new () => {
    setBasePath: (path: string) => void;
    getRouter: () => RequestHandler;
  };
}

export async function setupAuthKitBullBoard(
  app: INestApplication,
  boardOptions: BullBoardOptions = {},
): Promise<boolean> {
  if (!boardOptions.enabled) {
    return false;
  }

  const options = app.get<ResolvedAuthKitOptions>(AUTH_KIT_OPTIONS);
  const hasBasic = Boolean(boardOptions.basicAuth?.username && boardOptions.basicAuth.password);
  const hasCustomAuth = Boolean(boardOptions.authMiddleware);

  if (options.nodeEnv === 'production' && !hasBasic && !hasCustomAuth) {
    throw new Error('Bull Board cannot be enabled in production without authentication');
  }

  const mailQueueService = app.get(MailQueueService);
  const queue = mailQueueService.getQueue();
  if (!queue) {
    return false;
  }

  const apiModuleName = '@bull-board/api';
  const expressModuleName = '@bull-board/express';
  const bullApi = (await import(apiModuleName)) as BullBoardModules & {
    BullMQAdapter?: BullBoardModules['BullMQAdapter'];
  };
  const bullExpress = (await import(expressModuleName)) as Pick<
    BullBoardModules,
    'ExpressAdapter'
  >;

  const serverAdapter = new bullExpress.ExpressAdapter();
  const mountPath = boardOptions.path ?? '/admin/queues';
  serverAdapter.setBasePath(mountPath);

  const AdapterClass = bullApi.BullMQAdapter;
  bullApi.createBullBoard({
    queues: [new AdapterClass(queue, { readOnlyMode: boardOptions.readOnly ?? true })],
    serverAdapter,
  });

  if (boardOptions.authMiddleware) {
    app.use(mountPath, boardOptions.authMiddleware);
  } else if (boardOptions.basicAuth) {
    app.use(
      mountPath,
      createBullBoardBasicAuthMiddleware(
        boardOptions.basicAuth.username,
        boardOptions.basicAuth.password,
      ),
    );
  }

  app.use(mountPath, serverAdapter.getRouter());
  return true;
}
