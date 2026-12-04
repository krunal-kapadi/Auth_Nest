import { Injectable } from '@nestjs/common';
import type { MailProvider, SendMailPayload } from '../mail-provider.interface';

export interface SesSenderClient {
  sendEmail(payload: SendMailPayload): Promise<void>;
}

@Injectable()
export class SesMailProvider implements MailProvider {
  constructor(private readonly client: SesSenderClient) { }

  async send(payload: SendMailPayload): Promise<void> {
    await this.client.sendEmail(payload);
  }
}
