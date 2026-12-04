import { Inject, Injectable } from '@nestjs/common';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';

@Injectable()
export class PasswordPolicyService {
  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  validate(password: string): void {
    const policy = this.options.password;
    const violations: string[] = [];

    if (password.length < policy.minLength) {
      violations.push(`Password must be at least ${String(policy.minLength)} characters`);
    }
    if (password.length > policy.maxLength) {
      violations.push(`Password must be at most ${String(policy.maxLength)} characters`);
    }
    if (policy.requireUppercase && !/\p{Lu}/u.test(password)) {
      violations.push('Password must contain at least one uppercase letter');
    }
    if (policy.requireLowercase && !/\p{Ll}/u.test(password)) {
      violations.push('Password must contain at least one lowercase letter');
    }
    if (policy.requireDigit && !/\p{Nd}/u.test(password)) {
      violations.push('Password must contain at least one digit');
    }
    if (policy.requireSpecial && !/[^\p{L}\p{N}]/u.test(password)) {
      violations.push('Password must contain at least one special character');
    }

    if (violations.length > 0) {
      throw new AuthException(AuthErrorCode.AUTH_PASSWORD_WEAK, {
        message: 'Password does not meet complexity requirements',
        details: violations,
      });
    }
  }
}
