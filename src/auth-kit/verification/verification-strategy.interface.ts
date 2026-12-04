import type { BaseUser } from '../users/base-user.entity';

export interface VerificationStrategy {
  sendVerification(user: BaseUser, locale?: string): Promise<void>;
  verify(user: BaseUser, credential: string): Promise<void>;
}
