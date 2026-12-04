import { Inject, Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import type { MailProvider, SendMailPayload } from './mail-provider.interface';

@Injectable()
export class SmtpMailProvider implements MailProvider {
  private readonly logger = new Logger(SmtpMailProvider.name);
  private readonly transporter: Transporter;

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    options: ResolvedAuthKitOptions,
  ) {
    const smtp = options.mail.smtp;
    if (smtp?.host) {
      this.transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure ?? false,
        auth: smtp.user
          ? {
            user: smtp.user,
            pass: smtp.pass ?? '',
          }
          : undefined,
      });
    } else {
      this.logger.warn('SMTP host not configured; using nodemailer jsonTransport');
      this.transporter = nodemailer.createTransport({ jsonTransport: true });
    }
  }

  async send(payload: SendMailPayload): Promise<void> {
    await this.transporter.sendMail({
      from: payload.from,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });
  }
}
