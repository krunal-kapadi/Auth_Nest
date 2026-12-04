import type { MailTemplateName } from './mail.types';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export interface TemplateRenderer {
  render(
    template: MailTemplateName,
    context: Record<string, unknown>,
    locale?: string,
  ): Promise<RenderedMail>;
}
