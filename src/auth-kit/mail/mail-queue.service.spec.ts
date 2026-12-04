import { mergeWithDefaults } from '../auth-kit.options';
import type { MailProcessorService } from './mail-processor.service';
import { MailQueueService } from './mail-queue.service';

describe('MailQueueService', () => {
  const options = mergeWithDefaults({
    jwt: {
      issuer: 'auth-kit',
      audience: 'app',
      accessSecret: 'a'.repeat(32),
      refreshSecret: 'b'.repeat(32),
    },
    otp: { pepper: 'c'.repeat(16) },
    mail: { attempts: 5, backoffMs: 2000 },
  });

  it('falls back to inline processor when Redis is unavailable', async () => {
    const handleMock = jest.fn<Promise<void>, [unknown]>().mockResolvedValue(undefined);
    const processor = {
      handle: handleMock,
    } as unknown as MailProcessorService;

    const service = new MailQueueService(options, null, processor);
    service.onModuleInit();

    await service.enqueue({
      template: 'welcome',
      to: 'user@example.com',
      locale: 'en',
      context: {},
    });

    expect(handleMock).toHaveBeenCalledTimes(1);
    const payload = JSON.stringify(handleMock.mock.calls[0]?.[0]);
    expect(payload).not.toContain('passwordHash');
    expect(payload).not.toContain('accessSecret');
    expect(payload).not.toContain('refreshSecret');
    expect(payload).not.toContain('pepper');
  });
});
