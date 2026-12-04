export interface SendMailPayload {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailProvider {
  send(payload: SendMailPayload): Promise<void>;
}
