import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import type { PasswordBreachChecker } from './password-breach-checker.interface';

@Injectable()
export class HibpPasswordBreachChecker implements PasswordBreachChecker {
  private readonly logger = new Logger(HibpPasswordBreachChecker.name);

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async assertNotBreached(password: string): Promise<void> {
    if (!this.options.features.breachedPasswordCheck) {
      return;
    }

    const sha1 = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    let body: string;
    try {
      const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
        headers: {
          'Add-Padding': 'true',
          'User-Agent': 'auth-kit-hibp-check',
        },
        signal: AbortSignal.timeout(this.options.hibp.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`HIBP HTTP ${String(response.status)}`);
      }
      body = await response.text();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      this.logger.warn({ err: msg }, 'HIBP breached password check failed');
      if (this.options.hibp.failMode === 'closed') {
        throw new AuthException(AuthErrorCode.AUTH_PASSWORD_BREACHED, {
          message: 'Unable to verify password against breach database',
        });
      }
      return;
    }

    const count = this.findSuffixCount(body, suffix);
    if (count >= this.options.hibp.minBreachCount) {
      throw new AuthException(AuthErrorCode.AUTH_PASSWORD_BREACHED, {
        message: 'This password has appeared in a known data breach and cannot be used',
      });
    }
  }

  private findSuffixCount(body: string, suffix: string): number {
    for (const line of body.split(/\r?\n/)) {
      const [lineSuffix, rawCount] = line.trim().split(':');
      if (lineSuffix?.toUpperCase() === suffix) {
        const parsed = Number.parseInt(rawCount ?? '0', 10);
        return Number.isNaN(parsed) ? 0 : parsed;
      }
    }
    return 0;
  }
}
