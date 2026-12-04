import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  canActivate(context: ExecutionContext): boolean {
    const cookieMode =
      this.options.delivery.mode === 'cookie' || this.options.features.cookieMode;
    if (!cookieMode) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      return true;
    }

    const cookieToken = this.extractCookie(req, this.options.delivery.cookie.csrfName);
    const headerRaw = req.headers[this.options.delivery.cookie.csrfHeaderName];
    const headerToken = typeof headerRaw === 'string' ? headerRaw : undefined;

    if (!cookieToken || !headerToken || !this.constantTimeEqual(cookieToken, headerToken)) {
      throw new AuthException(AuthErrorCode.AUTH_CSRF_INVALID, {
        message: 'Invalid or missing CSRF token',
      });
    }

    return true;
  }

  private extractCookie(req: Request, name: string): string | undefined {
    const raw = req.headers.cookie;
    if (!raw) {
      return undefined;
    }
    for (const part of raw.split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === name) {
        return decodeURIComponent(rest.join('='));
      }
    }
    return undefined;
  }

  private constantTimeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) {
      return false;
    }
    return timingSafeEqual(bufA, bufB);
  }
}
