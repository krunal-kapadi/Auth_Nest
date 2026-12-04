import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';

@Injectable()
export class PasswordHasher implements OnModuleInit {
  private dummyHashPromise: Promise<string> | null = null;

  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
  ) { }

  async onModuleInit(): Promise<void> {
    await this.getDummyHash();
  }

  async hash(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: this.options.password.hash.memoryCost,
      timeCost: this.options.password.hash.timeCost,
      parallelism: this.options.password.hash.parallelism,
    });
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  async verifyDummy(password: string): Promise<void> {
    const dummy = await this.getDummyHash();
    await this.verify(dummy, password);
  }

  private getDummyHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = this.hash('auth-kit-dummy-password-for-timing');
    }
    return this.dummyHashPromise;
  }
}
