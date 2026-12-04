import { Global, Module, type Type } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  AUTH_KIT_OPTIONS,
  AUTH_MAIL_PROVIDER,
  AUTH_TEMPLATE_RENDERER,
} from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { HandlebarsTemplateRenderer } from './handlebars-template.renderer';
import type { MailProvider } from './mail-provider.interface';
import { MailProcessorService } from './mail-processor.service';
import { MailQueueService } from './mail-queue.service';
import { MailWorkerService } from './mail-worker.service';
import { SmtpMailProvider } from './smtp-mail.provider';
import type { TemplateRenderer } from './template-renderer.interface';

function isConstructor<T>(val: Type<T> | T): val is Type<T> {
  return typeof val === 'function';
}

@Global()
@Module({
  providers: [
    SmtpMailProvider,
    HandlebarsTemplateRenderer,
    {
      provide: AUTH_MAIL_PROVIDER,
      inject: [AUTH_KIT_OPTIONS, ModuleRef, SmtpMailProvider],
      useFactory: async (
        options: ResolvedAuthKitOptions,
        moduleRef: ModuleRef,
        defaultProvider: SmtpMailProvider,
      ): Promise<MailProvider> => {
        const custom = options.mail.provider;
        if (!custom) {
          return defaultProvider;
        }
        if (isConstructor(custom)) {
          return moduleRef.create(custom);
        }
        return custom;
      },
    },
    {
      provide: AUTH_TEMPLATE_RENDERER,
      inject: [AUTH_KIT_OPTIONS, ModuleRef, HandlebarsTemplateRenderer],
      useFactory: async (
        options: ResolvedAuthKitOptions,
        moduleRef: ModuleRef,
        defaultRenderer: HandlebarsTemplateRenderer,
      ): Promise<TemplateRenderer> => {
        const custom = options.mail.templateRenderer;
        if (!custom) {
          return defaultRenderer;
        }
        if (isConstructor(custom)) {
          return moduleRef.create(custom);
        }
        return custom;
      },
    },
    MailProcessorService,
    MailQueueService,
    MailWorkerService,
  ],
  exports: [AUTH_MAIL_PROVIDER, AUTH_TEMPLATE_RENDERER, MailProcessorService, MailQueueService],
})
export class AuthKitMailModule { }
