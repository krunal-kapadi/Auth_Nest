import { type ArgumentMetadata, Inject, Injectable, type PipeTransform, type Type } from '@nestjs/common';
import { AUTH_REGISTER_DTO } from '../auth-kit.constants';
import type { BaseRegisterDto } from '../auth/dto/register.dto';
import { createAuthValidationPipe } from './auth-validation.pipe';

@Injectable()
export class DynamicRegisterPipe implements PipeTransform {
  private readonly validationPipe = createAuthValidationPipe();

  constructor(
    @Inject(AUTH_REGISTER_DTO)
    private readonly registerDtoClass: Type<BaseRegisterDto>,
  ) { }

  async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    if (metadata.type !== 'body') {
      return value;
    }
    return this.validationPipe.transform(value, {
      ...metadata,
      metatype: this.registerDtoClass,
    });
  }
}
