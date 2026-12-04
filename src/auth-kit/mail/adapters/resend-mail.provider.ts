import { Injectable } from '@nestjs/common';
import type { MailProvider, SendMailPayload } from '../mail-provider.interface';

@Injectable()
export class ResendMailProvider implements MailProvider {
  constructor(private readonly apiKey: string) { }

  async send(payload: SendMailPayload): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: payload.from,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    });

    if (!res.ok) {
      throw new Error(`Resend delivery failed with status ${String(res.status)}`);
    }
  }
}
