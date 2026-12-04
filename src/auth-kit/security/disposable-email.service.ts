import { Inject, Injectable } from '@nestjs/common';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';

export const DEFAULT_DISPOSABLE_DOMAINS: string[] = [
  'mailinator.com',
  'guerrillamail.com',
  '10minutemail.com',
  'temp-mail.org',
  'yopmail.com',
  'trashmail.com',
];

@Injectable()
export class DisposableEmailService {
  private readonly domains: Set<string>;

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) {
    this.domains = new Set(options.security.disposableDomains.map((d) => d.toLowerCase()));
  }

  assertAllowed(normalizedEmail: string): void {
    if (!this.options.features.disposableEmailBlock) {
      return;
    }
    const domain = normalizedEmail.split('@')[1]?.toLowerCase();
    if (domain && this.domains.has(domain)) {
      throw new AuthException(AuthErrorCode.AUTH_EMAIL_DISPOSABLE, {
        message: 'Disposable email addresses are not allowed',
      });
    }
  }
}
