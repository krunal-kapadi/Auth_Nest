import { AuthKitInit1700000000000 } from './1700000000000-auth-kit-init';
import { AuthKitUsers1700000001000 } from './1700000001000-auth-kit-users';
import { AuthKitRefreshTokens1700000003000 } from './1700000003000-auth-kit-refresh-tokens';
import { AuthKitLoginAttempts1700000004000 } from './1700000004000-auth-kit-login-attempts';

export {
  AuthKitInit1700000000000,
  AuthKitUsers1700000001000,
  AuthKitRefreshTokens1700000003000,
  AuthKitLoginAttempts1700000004000,
};

export const AUTH_KIT_MIGRATIONS = [
  AuthKitInit1700000000000,
  AuthKitUsers1700000001000,
  AuthKitRefreshTokens1700000003000,
  AuthKitLoginAttempts1700000004000,
];
