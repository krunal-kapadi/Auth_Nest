import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { I18nService } from './i18n.service';

describe('I18nService', () => {
  const service = new I18nService();

  it('resolves locale by x-lang, then Accept-Language q-values, then userLocale, then en', () => {
    expect(
      service.resolveLocale(
        { headers: { 'x-lang': 'hi_IN', 'accept-language': 'en-US,en;q=0.9' } },
        'en',
      ),
    ).toBe('hi-in');

    expect(
      service.resolveLocale({ headers: { 'accept-language': 'en;q=0.5, hi-IN;q=0.9' } }),
    ).toBe('hi-in');

    expect(service.resolveLocale({ headers: {} }, 'hi')).toBe('hi');
    expect(service.resolveLocale({ headers: {} })).toBe('en');
  });

  it('falls back regionally hi-IN -> hi -> en', () => {
    const translated = service.translateError(
      AuthErrorCode.AUTH_INVALID_CREDENTIALS,
      'hi-in',
      'fallback',
    );
    expect(translated).toBe('अमान्य क्रेडेंशियल');
  });

  it('ensures every locale has all keys present in en and covers all AuthErrorCodes', () => {
    const enJson = JSON.parse(
      readFileSync(join(__dirname, 'locales', 'en', 'auth.json'), 'utf8'),
    ) as { errors: Record<string, string> };
    const hiJson = JSON.parse(
      readFileSync(join(__dirname, 'locales', 'hi', 'auth.json'), 'utf8'),
    ) as { errors: Record<string, string> };

    for (const code of Object.values(AuthErrorCode)) {
      expect(enJson.errors[code]).toBeDefined();
    }

    for (const key of Object.keys(enJson.errors)) {
      expect(hiJson.errors[key]).toBeDefined();
      expect(hiJson.errors[key]?.length).toBeGreaterThan(0);
    }
  });
});
