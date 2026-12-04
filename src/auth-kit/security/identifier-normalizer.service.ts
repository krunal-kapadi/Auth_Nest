import { Inject, Injectable } from '@nestjs/common';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { LoginIdentifier, ResolvedAuthKitOptions } from '../auth-kit.options';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';

@Injectable()
export class IdentifierNormalizer {
  private readonly reservedSet: Set<string>;

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) {
    this.reservedSet = new Set(options.username.reservedNames.map((n) => n.toLowerCase()));
  }

  normalizeEmail(email: string): string {
    return email.normalize('NFKC').trim().toLowerCase();
  }

  normalizeUsername(raw: string): string {
    const normalized = raw.normalize('NFKC').trim().toLowerCase();
    const { minLength, maxLength } = this.options.username;

    if (normalized.length < minLength || normalized.length > maxLength) {
      throw new AuthException(AuthErrorCode.AUTH_VALIDATION_FAILED, {
        message: `Username must be between ${String(minLength)} and ${String(maxLength)} characters`,
      });
    }

    if (!/^[a-z0-9_]+$/.test(normalized)) {
      throw new AuthException(AuthErrorCode.AUTH_VALIDATION_FAILED, {
        message: 'Username may only contain lowercase letters, numbers, and underscores',
      });
    }

    if (this.reservedSet.has(normalized)) {
      throw new AuthException(AuthErrorCode.AUTH_VALIDATION_FAILED, {
        message: 'Username is reserved',
      });
    }

    return normalized;
  }

  normalizePhone(raw: string): string {
    const trimmed = raw.normalize('NFKC').trim();
    const parsed = parsePhoneNumberFromString(trimmed, this.options.phone.defaultCountry);
    if (!parsed || !parsed.isValid()) {
      throw new AuthException(AuthErrorCode.AUTH_VALIDATION_FAILED, {
        message: 'Invalid phone number',
      });
    }
    return parsed.number;
  }

  normalizeIdentifier(raw: string, mode: LoginIdentifier = this.options.loginIdentifier): string {
    switch (mode) {
      case 'email':
        return this.normalizeEmail(raw);
      case 'username':
        return this.normalizeUsername(raw);
      case 'phone':
        return this.normalizePhone(raw);
    }
  }
}
