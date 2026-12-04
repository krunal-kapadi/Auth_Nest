import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { AUTH_CAPTCHA_VERIFIER, AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { CaptchaVerificationInput, CaptchaVerifier } from './captcha-verifier.interface';

export class TurnstileCaptchaVerifier implements CaptchaVerifier {
  constructor(
    private readonly secretKey: string,
    private readonly timeoutMs = 3000,
  ) { }

  async verify(input: CaptchaVerificationInput): Promise<boolean> {
    const form = new URLSearchParams({
      secret: this.secretKey,
      response: input.token,
    });
    if (input.ip) {
      form.set('remoteip', input.ip);
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`Turnstile HTTP ${String(res.status)}`);
    }
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  }
}

export class HCaptchaVerifier implements CaptchaVerifier {
  constructor(
    private readonly secretKey: string,
    private readonly timeoutMs = 3000,
  ) { }

  async verify(input: CaptchaVerificationInput): Promise<boolean> {
    const form = new URLSearchParams({
      secret: this.secretKey,
      response: input.token,
    });
    if (input.ip) {
      form.set('remoteip', input.ip);
    }

    const res = await fetch('https://api.hcaptcha.com/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`hCaptcha HTTP ${String(res.status)}`);
    }
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  }
}

@Injectable()
export class CaptchaService {
  private readonly logger = new Logger(CaptchaService.name);

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    @Inject(AUTH_CAPTCHA_VERIFIER)
    private readonly verifier: CaptchaVerifier | null,
  ) { }

  async verifyIfRequired(
    route: string,
    req: Request,
    forceRequired = false,
  ): Promise<void> {
    const routeEnabled =
      this.options.features.captcha && this.options.captcha.routes.includes(route);

    if (!routeEnabled && !forceRequired) {
      return;
    }

    const bypassHeader = this.options.captcha.bypassHeader;
    const bypassToken = this.options.captcha.bypassToken;
    if (bypassHeader && bypassToken) {
      const providedBypass = req.headers[bypassHeader.toLowerCase()];
      if (typeof providedBypass === 'string' && providedBypass === bypassToken) {
        return;
      }
    }

    const tokenHeader = req.headers[this.options.captcha.headerName];
    const bodyRecord =
      typeof req.body === 'object' && req.body !== null
        ? (req.body as Record<string, unknown>)
        : undefined;
    const tokenBody = typeof bodyRecord?.['captchaToken'] === 'string'
      ? bodyRecord['captchaToken']
      : undefined;
    const token = typeof tokenHeader === 'string' ? tokenHeader : tokenBody;

    if (!token) {
      throw new AuthException(AuthErrorCode.AUTH_CAPTCHA_FAILED, {
        message: 'Captcha verification is required',
      });
    }

    if (!this.verifier) {
      this.logger.warn('Captcha required but no CaptchaVerifier is configured');
      if (this.options.captcha.failMode === 'closed') {
        throw new AuthException(AuthErrorCode.AUTH_CAPTCHA_FAILED, {
          message: 'Captcha verification unavailable',
        });
      }
      return;
    }

    try {
      const ok = await this.verifier.verify({ token, ip: req.ip });
      if (!ok) {
        throw new AuthException(AuthErrorCode.AUTH_CAPTCHA_FAILED, {
          message: 'Captcha verification failed',
        });
      }
    } catch (err: unknown) {
      if (err instanceof AuthException) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Unknown error';
      this.logger.warn({ err: msg }, 'Captcha provider unreachable');
      if (this.options.captcha.failMode === 'closed') {
        throw new AuthException(AuthErrorCode.AUTH_CAPTCHA_FAILED, {
          message: 'Captcha verification failed',
        });
      }
    }
  }
}
