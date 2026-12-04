import { HttpException, type HttpStatus } from '@nestjs/common';
import { AUTH_ERROR_STATUS, type AuthErrorCode } from './auth-error-code.enum';

export interface AuthExceptionOptions {
  message?: string;
  details?: unknown[];
  statusCode?: HttpStatus;
}

export class AuthException extends HttpException {
  public readonly code: AuthErrorCode;
  public readonly details: unknown[];

  constructor(code: AuthErrorCode, options?: AuthExceptionOptions) {
    const statusCode = options?.statusCode ?? AUTH_ERROR_STATUS[code];
    const message = options?.message ?? code;
    super({ code, message, details: options?.details ?? [] }, statusCode);
    this.code = code;
    this.details = options?.details ?? [];
  }
}
