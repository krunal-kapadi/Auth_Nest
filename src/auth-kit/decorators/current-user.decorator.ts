import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { BaseUser } from '../users/base-user.entity';

type RequestWithUser = Request & { user?: BaseUser };

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): BaseUser | undefined => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    return request.user;
  },
);
