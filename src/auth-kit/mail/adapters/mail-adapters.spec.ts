import { ResendMailProvider } from './resend-mail.provider';
import { SendGridMailProvider } from './sendgrid-mail.provider';
import { SesMailProvider, type SesSenderClient } from './ses-mail.provider';

describe('Mail Adapters', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const payload = {
    from: 'noreply@example.com',
    to: 'user@example.com',
    subject: 'Hello',
    html: '<p>Hi</p>',
    text: 'Hi',
  };

  it('SendGridMailProvider posts to SendGrid API', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 202 });
    global.fetch = fetchMock;

    const provider = new SendGridMailProvider('sg-key');
    await provider.send(payload);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.sendgrid.com/v3/mail/send',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('ResendMailProvider posts to Resend API', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock;

    const provider = new ResendMailProvider('re-key');
    await provider.send(payload);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('SesMailProvider delegates to SesSenderClient', async () => {
    const client: SesSenderClient = { sendEmail: jest.fn().mockResolvedValue(undefined) };
    const provider = new SesMailProvider(client);
    await provider.send(payload);
    expect(client.sendEmail).toHaveBeenCalledWith(payload);
  });
});
