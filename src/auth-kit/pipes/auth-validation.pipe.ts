import { ValidationPipe, type ValidationError } from '@nestjs/common';
import { AuthErrorCode } from '../errors/auth-error-code.enum';
import { AuthException } from '../errors/auth.exception';

interface ValidationDetail {
  field: string;
  constraints: string[];
}

function flattenValidationErrors(errors: ValidationError[], parent = ''): ValidationDetail[] {
  const details: ValidationDetail[] = [];

  for (const err of errors) {
    const field = parent ? `${parent}.${err.property}` : err.property;
    if (err.constraints) {
      details.push({
        field,
        constraints: Object.values(err.constraints),
      });
    }
    if (err.children && err.children.length > 0) {
      details.push(...flattenValidationErrors(err.children, field));
    }
  }

  return details;
}

export function createAuthValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors: ValidationError[]) => {
      return new AuthException(AuthErrorCode.AUTH_VALIDATION_FAILED, {
        message: 'Validation failed',
        details: flattenValidationErrors(errors),
      });
    },
  });
}
