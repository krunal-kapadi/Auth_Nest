import { Inject, Injectable } from '@nestjs/common';
import * as Handlebars from 'handlebars';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { MailTemplateName } from './mail.types';
import type { RenderedMail, TemplateRenderer } from './template-renderer.interface';

const DEFAULT_SUBJECTS: Record<MailTemplateName, string> = {
  'verify-account': 'Verify your account',
  'reset-password': 'Reset your password',
  welcome: 'Welcome!',
  'password-changed': 'Your password was changed',
  'new-device-login': 'New device sign-in detected',
  'change-email': 'Verify your new email address',
  'email-changed': 'Your email address was changed',
  'account-deleted': 'Your account has been deleted',
};

@Injectable()
export class HandlebarsTemplateRenderer implements TemplateRenderer {
  private readonly cache = new Map<string, Handlebars.TemplateDelegate>();
  private readonly builtinDir = join(__dirname, 'templates');

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async render(
    template: MailTemplateName,
    context: Record<string, unknown>,
    locale = 'en',
  ): Promise<RenderedMail> {
    const mergedContext = {
      appName: this.options.mail.appName,
      ...context,
    };

    const [htmlTpl, textTpl] = await Promise.all([
      this.loadTemplate(template, 'html', locale),
      this.loadTemplate(template, 'text', locale),
    ]);

    return {
      subject: `${this.options.mail.appName} — ${DEFAULT_SUBJECTS[template]}`,
      html: htmlTpl(mergedContext),
      text: textTpl(mergedContext),
    };
  }

  private async loadTemplate(
    template: MailTemplateName,
    variant: 'html' | 'text',
    locale: string,
  ): Promise<Handlebars.TemplateDelegate> {
    const fileName = `${template}.${variant}.hbs`;
    const cacheKey = `${locale}:${fileName}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const candidates: string[] = [];
    if (this.options.mail.templatesPath) {
      candidates.push(join(this.options.mail.templatesPath, locale, fileName));
      candidates.push(join(this.options.mail.templatesPath, 'en', fileName));
    }
    candidates.push(join(this.builtinDir, locale, fileName));
    candidates.push(join(this.builtinDir, 'en', fileName));

    const found = candidates.find((p) => existsSync(p));
    if (!found) {
      throw new Error(`Mail template not found: ${fileName} (locale: ${locale})`);
    }

    const source = await readFile(found, 'utf8');
    const compiled = Handlebars.compile(source);
    this.cache.set(cacheKey, compiled);
    return compiled;
  }
}
