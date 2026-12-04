import * as Joi from 'joi';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';

export interface ValidatedEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  REDIS_URL?: string;
  REDIS_FALLBACK: 'memory' | 'none';
  JWT_ALG: 'HS256' | 'RS256';
  JWT_ACCESS_SECRET?: string;
  JWT_REFRESH_SECRET?: string;
  JWT_ACCESS_TTL: string;
  JWT_REFRESH_TTL: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  TOKEN_DELIVERY: 'body' | 'cookie';
  OTP_PEPPER: string;
  TABLE_PREFIX: string;
  LOGIN_IDENTIFIER: 'email' | 'username' | 'phone';
  SWAGGER_ENABLED: boolean;
  LOG_LEVEL: string;
  APP_NAME: string;
  MAIL_FROM: string;
  MAIL_HOST?: string;
  MAIL_PORT: number;
  MAIL_SECURE: boolean;
  MAIL_USER?: string;
  MAIL_PASS?: string;
  MAIL_WORKER_MODE: 'inline' | 'standalone' | 'off';
}

export const envValidationSchema = Joi.object<ValidatedEnv>({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(3000),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .required(),
  REDIS_URL: Joi.string()
    .uri({ scheme: ['redis', 'rediss'] })
    .optional(),
  REDIS_FALLBACK: Joi.string().valid('memory', 'none').default('none'),
  JWT_ALG: Joi.string().valid('HS256', 'RS256').default('HS256'),
  JWT_ACCESS_SECRET: Joi.string().min(32).when('JWT_ALG', {
    is: 'HS256',
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  JWT_REFRESH_SECRET: Joi.string()
    .min(32)
    .invalid(Joi.ref('JWT_ACCESS_SECRET'))
    .when('JWT_ALG', {
      is: 'HS256',
      then: Joi.required(),
      otherwise: Joi.optional(),
    })
    .messages({
      'any.invalid': 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
    }),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  JWT_REFRESH_TTL: Joi.string().default('7d'),
  JWT_ISSUER: Joi.string().min(1).required(),
  JWT_AUDIENCE: Joi.string().min(1).required(),
  TOKEN_DELIVERY: Joi.string().valid('body', 'cookie').default('body'),
  OTP_PEPPER: Joi.string().min(16).required(),
  TABLE_PREFIX: Joi.string()
    .pattern(/^[a-z_][a-z0-9_]*$/)
    .default('auth_'),
  LOGIN_IDENTIFIER: Joi.string().valid('email', 'username', 'phone').default('email'),
  SWAGGER_ENABLED: Joi.boolean().default(true),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),
  APP_NAME: Joi.string().default('AuthKit'),
  MAIL_FROM: Joi.string().default('no-reply@example.com'),
  MAIL_HOST: Joi.string().optional().allow(''),
  MAIL_PORT: Joi.number().port().default(1025),
  MAIL_SECURE: Joi.boolean().default(false),
  MAIL_USER: Joi.string().optional().allow(''),
  MAIL_PASS: Joi.string().optional().allow(''),
  MAIL_WORKER_MODE: Joi.string().valid('inline', 'standalone', 'off').default('inline'),
})
  .custom((value: ValidatedEnv, helpers) => {
    if (value.NODE_ENV === 'production' && value.REDIS_FALLBACK === 'memory') {
      return helpers.message({
        custom: 'REDIS_FALLBACK=memory is forbidden in production',
      });
    }
    if (!value.REDIS_URL && value.REDIS_FALLBACK !== 'memory') {
      return helpers.message({
        custom: 'REDIS_URL is required unless REDIS_FALLBACK=memory in non-production',
      });
    }
    return value;
  })
  .unknown(true);

export function validateEnv(config: Record<string, unknown>): ValidatedEnv {
  const result = envValidationSchema.validate(config, {
    abortEarly: false,
    convert: true,
  });

  if (result.error) {
    throw new Error(`Config validation error: ${result.error.message}`);
  }

  return result.value;
}

export function validateAuthKitOptions(options: ResolvedAuthKitOptions): void {
  if (options.nodeEnv === 'production' && options.redis.fallback === 'memory') {
    throw new Error(
      'AuthKit configuration error: in-memory Redis fallback is forbidden in production',
    );
  }

  if (!options.redis.url && !options.redis.client && options.redis.fallback !== 'memory') {
    throw new Error(
      'AuthKit configuration error: redis.url or redis.client is required when redis.fallback is "none"',
    );
  }

  if (options.jwt.alg === 'HS256') {
    if (!options.jwt.accessSecret || options.jwt.accessSecret.length < 32) {
      throw new Error(
        'AuthKit configuration error: jwt.accessSecret must be at least 32 characters',
      );
    }
    if (!options.jwt.refreshSecret || options.jwt.refreshSecret.length < 32) {
      throw new Error(
        'AuthKit configuration error: jwt.refreshSecret must be at least 32 characters',
      );
    }
    if (options.jwt.accessSecret === options.jwt.refreshSecret) {
      throw new Error(
        'AuthKit configuration error: jwt.refreshSecret must differ from jwt.accessSecret',
      );
    }
  }

  if (!options.otp.pepper || options.otp.pepper.length < 16) {
    throw new Error('AuthKit configuration error: otp.pepper must be at least 16 characters');
  }
}
