import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AUTH_KIT_OPTIONS,
  AUTH_MAIL_PROVIDER,
  AUTH_TEMPLATE_RENDERER,
} from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { MailProvider } from './mail-provider.interface';
import type { MailJobData } from './mail.types';
import type { TemplateRenderer } from './template-renderer.interface';

@Injectable()
export class MailProcessorService {
  private readonly logger = new Logger(MailProcessorService.name);

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    @Inject(AUTH_TEMPLATE_RENDERER)
    private readonly renderer: TemplateRenderer,
    @Inject(AUTH_MAIL_PROVIDER)
    private readonly mailProvider: MailProvider,
  ) { }

  async handle(data: MailJobData): Promise<void> {
    const rendered = await this.renderer.render(data.template, data.context, data.locale);
    await this.mailProvider.send({
      from: this.options.mail.from,
      to: data.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
    this.logger.debug({ template: data.template, to: data.to }, 'Mail sent');
  }
}
