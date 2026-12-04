import { Inject, Injectable } from '@nestjs/common';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { MailQueueService } from '../mail/mail-queue.service';
import { OtpService } from '../otp/otp.service';
import type { BaseUser } from '../users/base-user.entity';
import type { VerificationStrategy } from './verification-strategy.interface';

@Injectable()
export class OtpVerificationStrategy implements VerificationStrategy {
  constructor(
    private readonly otpService: OtpService,
    private readonly mailQueue: MailQueueService,
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async sendVerification(user: BaseUser, locale ?: string): Promise < void> {
      const otp = await this.otpService.issue('verify-account', user.id);
      const ttlMinutes = Math.max(1, Math.round(this.options.otp.ttlSeconds / 60));

      await this.mailQueue.enqueue({
        template: 'verify-account',
        to: user.email,
        locale,
        context: {
          otp,
          ttlMinutes,
        },
      });
    }

  async verify(user: BaseUser, credential: string): Promise < void> {
      await this.otpService.verify('verify-account', user.id, credential);
    }
  }
