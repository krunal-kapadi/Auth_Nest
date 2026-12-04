import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth_kit_is_public';
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
