import { Injectable } from '@nestjs/common';
import type { MailProvider, SendMailPayload } from '../mail-provider.interface';

@Injectable()
export class SendGridMailProvider implements MailProvider {
  constructor(private readonly apiKey: string) { }

  async send(payload: SendMailPayload): Promise<void> {
    const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: payload.to }] }],
        from: { email: payload.from },
        subject: payload.subject,
        content: [
          { type: 'text/plain', value: payload.text },
          { type: 'text/html', value: payload.html },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`SendGrid delivery failed with status ${String(res.status)}`);
    }
  }
}
