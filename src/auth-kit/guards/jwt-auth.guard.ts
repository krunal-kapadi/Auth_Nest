import { type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';

@Injectable()
export class JwtAuthGuard extends AuthGuard('auth-kit-jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext): ReturnType<typeof AuthGuard.prototype.canActivate> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    return super.canActivate(context);
  }

  override handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser,
    info: unknown,
  ): TUser {
    if (err instanceof AuthException) {
      throw err;
    }
    if (err || !user) {
      const infoObj =
        typeof info === 'object' && info !== null ? (info as { name?: string; message?: string }) : {};

      if (infoObj.name === 'TokenExpiredError') {
        throw new AuthException(AuthErrorCode.AUTH_TOKEN_EXPIRED, {
          message: 'Access token has expired',
        });
      }
      if (infoObj.message === 'No auth token') {
        throw new AuthException(AuthErrorCode.AUTH_TOKEN_MISSING, {
          message: 'Authorization token is missing',
        });
      }
      throw new AuthException(AuthErrorCode.AUTH_TOKEN_INVALID, {
        message: 'Access token is invalid',
      });
    }
    return user;
  }
}
