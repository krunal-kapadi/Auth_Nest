import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { map, type Observable } from 'rxjs';

type RequestWithId = Omit<Request, 'id'> & {
  id?: unknown;
};

export interface SuccessEnvelope<T> {
  data: T;
  requestId: string;
}

@Injectable()
export class ResponseEnvelopeInterceptor<T> implements NestInterceptor<T, SuccessEnvelope<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<SuccessEnvelope<T>> {
    const request = context.switchToHttp().getRequest<RequestWithId>();
    const requestId =
      typeof request.id === 'string'
        ? request.id
        : typeof request.headers['x-request-id'] === 'string'
          ? request.headers['x-request-id']
          : 'unknown';

    return next.handle().pipe(
      map((data) => ({
        data,
        requestId,
      })),
    );
  }
}
