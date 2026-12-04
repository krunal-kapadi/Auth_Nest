import { type ArgumentsHost, BadRequestException, HttpStatus } from '@nestjs/common';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';
import { AuthExceptionFilter } from './auth-exception.filter';

describe('AuthExceptionFilter', () => {
  const createHost = (): {
    host: ArgumentsHost;
    status: jest.Mock;
    json: jest.Mock;
  } => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ id: 'req-123', url: '/v1/auth/login', method: 'POST', headers: {} }),
      }),
    } as unknown as ArgumentsHost;

    return { host, status, json };
  };

  it('formats AuthException with its error code and details', () => {
    const filter = new AuthExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(
      new AuthException(AuthErrorCode.AUTH_INVALID_CREDENTIALS, {
        message: 'Invalid credentials',
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(HttpStatus.UNAUTHORIZED);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 401,
        code: AuthErrorCode.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid credentials',
        requestId: 'req-123',
        details: [],
      }),
    );
  });

  it('maps BadRequestException to AUTH_VALIDATION_FAILED', () => {
    const filter = new AuthExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(new BadRequestException(['email must be an email']), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        code: AuthErrorCode.AUTH_VALIDATION_FAILED,
        details: ['email must be an email'],
      }),
    );
  });

  it('masks unknown errors as AUTH_INTERNAL_ERROR without leaking details', () => {
    const filter = new AuthExceptionFilter();
    const { host, status, json } = createHost();

    filter.catch(new Error('Sensitive DB connection string leaked'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        code: AuthErrorCode.AUTH_INTERNAL_ERROR,
        message: 'Internal server error',
        details: [],
      }),
    );
  });
});
