import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Request } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { AuthErrorCode } from '../errors/auth-error-code.enum';

interface LocaleBundle {
  errors?: Record<string, string>;
}

@Injectable()
export class I18nService {
  private readonly bundles = new Map<string, LocaleBundle>();
  private readonly builtinDir = join(__dirname, 'locales');
  private readonly defaultLocale: string;

  constructor(
    @Optional()
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options?: ResolvedAuthKitOptions,
  ) {
    this.defaultLocale = options?.i18n.defaultLocale ?? 'en';
  }

  resolveLocale(req?: Pick<Request, 'headers'>, userLocale?: string | null): string {
    const xLang = req?.headers['x-lang'];
    if (typeof xLang === 'string' && xLang.trim().length > 0) {
      return this.normalizeTag(xLang.trim());
    }

    const acceptLang = req?.headers['accept-language'];
    if (typeof acceptLang === 'string' && acceptLang.trim().length > 0) {
      const parsed = this.parseAcceptLanguage(acceptLang);
      if (parsed) {
        return parsed;
      }
    }

    if (userLocale && userLocale.trim().length > 0) {
      return this.normalizeTag(userLocale.trim());
    }

    return this.defaultLocale;
  }

  translateError(code: AuthErrorCode, locale: string, fallback: string): string {
    for (const candidate of this.candidateLocales(locale)) {
      const bundle = this.loadBundle(candidate);
      const msg = bundle.errors?.[code];
      if (msg) {
        return msg;
      }
    }
    return fallback;
  }

  formatDateTime(date: Date, locale: string): string {
    try {
      return new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    } catch {
      return new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date);
    }
  }

  private candidateLocales(locale: string): string[] {
    const normalized = this.normalizeTag(locale);
    const list: string[] = [normalized];
    const base = normalized.split('-')[0];
    if (base && base !== normalized) {
      list.push(base);
    }
    if (!list.includes(this.defaultLocale)) {
      list.push(this.defaultLocale);
    }
    if (!list.includes('en')) {
      list.push('en');
    }
    return list;
  }

  private normalizeTag(tag: string): string {
    return tag.replaceAll('_', '-').toLowerCase();
  }

  private parseAcceptLanguage(header: string): string | null {
    const entries = header
      .split(',')
      .map((part) => {
        const [rawTag, ...params] = part.trim().split(';');
        const qParam = params.find((p) => p.trim().startsWith('q='));
        const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
        return {
          tag: rawTag ? this.normalizeTag(rawTag.trim()) : '',
          q: Number.isNaN(q) ? 0 : q,
        };
      })
      .filter((e) => e.tag.length > 0 && e.tag !== '*' && e.q > 0)
      .sort((a, b) => b.q - a.q);

    return entries[0]?.tag ?? null;
  }

  private loadBundle(locale: string): LocaleBundle {
    const cached = this.bundles.get(locale);
    if (cached) {
      return cached;
    }

    let merged: LocaleBundle = {};
    const builtinPath = join(this.builtinDir, locale, 'auth.json');
    if (existsSync(builtinPath)) {
      merged = JSON.parse(readFileSync(builtinPath, 'utf8')) as LocaleBundle;
    }

    const customDir = this.options?.i18n.localesPath;
    if (customDir) {
      const customPath = join(customDir, locale, 'auth.json');
      if (existsSync(customPath)) {
        const custom = JSON.parse(readFileSync(customPath, 'utf8')) as LocaleBundle;
        merged = {
          errors: {
            ...(merged.errors ?? {}),
            ...(custom.errors ?? {}),
          },
        };
      }
    }

    this.bundles.set(locale, merged);
    return merged;
  }
}
