import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { I18nService } from '../i18n/i18n.service';

export interface ErrorEnvelope {
  statusCode: number;
  code: AuthErrorCode;
  message: string;
  requestId: string;
  timestamp: string;
  details: unknown[];
}

type RequestWithId = Omit<Request, 'id'> & {
  id?: unknown;
};

@Catch()
export class AuthExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AuthExceptionFilter.name);

  constructor(@Optional() private readonly i18n?: I18nService) { }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    const requestId =
      typeof request.id === 'string'
        ? request.id
        : typeof request.headers['x-request-id'] === 'string'
          ? request.headers['x-request-id']
          : 'unknown';

    const mapped = this.mapException(exception);
    const locale = this.i18n ? this.i18n.resolveLocale(request) : 'en';
    const message = this.i18n
      ? this.i18n.translateError(mapped.code, locale, mapped.message)
      : mapped.message;

    if (mapped.statusCode >= 500) {
      this.logger.error(
        {
          requestId,
          path: request.url,
          method: request.method,
          err: exception instanceof Error ? exception.message : String(exception),
        },
        'Unhandled server error',
      );
    }

    const body: ErrorEnvelope = {
      statusCode: mapped.statusCode,
      code: mapped.code,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      details: mapped.details,
    };

    const firstDetail = mapped.details[0];
    if (
      typeof firstDetail === 'object' &&
      firstDetail !== null &&
      typeof (firstDetail as { retryAfterSeconds?: unknown }).retryAfterSeconds === 'number'
    ) {
      response.setHeader(
        'Retry-After',
        String((firstDetail as { retryAfterSeconds: number }).retryAfterSeconds),
      );
    }

    response.status(mapped.statusCode).json(body);
  }

  private mapException(exception: unknown): {
    statusCode: number;
    code: AuthErrorCode;
    message: string;
    details: unknown[];
  } {
    if (exception instanceof AuthException) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const raw = exception.getResponse();
      const code = this.statusToErrorCode(statusCode);

      if (typeof raw === 'object') {
        const record = raw as Record<string, unknown>;
        const msg =
          typeof record['message'] === 'string'
            ? record['message']
            : Array.isArray(record['message'])
              ? 'Validation failed'
              : exception.message;
        const details = Array.isArray(record['details'])
          ? record['details']
          : Array.isArray(record['message'])
            ? record['message']
            : [];
        return { statusCode, code, message: msg, details };
      }

      return {
        statusCode,
        code,
        message: raw,
        details: [],
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: AuthErrorCode.AUTH_INTERNAL_ERROR,
      message: 'Internal server error',
      details: [],
    };
  }

  private statusToErrorCode(statusCode: number): AuthErrorCode {
    switch (statusCode) {
      case 400:
        return AuthErrorCode.AUTH_VALIDATION_FAILED;
      case 401:
        return AuthErrorCode.AUTH_TOKEN_INVALID;
      case 403:
        return AuthErrorCode.AUTH_CSRF_INVALID;
      case 429:
        return AuthErrorCode.AUTH_RATE_LIMITED;
      default:
        return AuthErrorCode.AUTH_INTERNAL_ERROR;
    }
  }
}
