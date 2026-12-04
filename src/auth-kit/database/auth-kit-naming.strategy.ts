import { DefaultNamingStrategy, type NamingStrategyInterface } from 'typeorm';

export class AuthKitNamingStrategy
  extends DefaultNamingStrategy
  implements NamingStrategyInterface {
  constructor(private readonly tablePrefix = 'auth_') {
    super();
  }

  override tableName(targetName: string, userSpecifiedName: string | undefined): string {
    const base = userSpecifiedName ?? super.tableName(targetName, userSpecifiedName);
    if (base.startsWith(this.tablePrefix)) {
      return base;
    }
    return `${this.tablePrefix}${base}`;
  }
}

export interface AuthKitTableNames {
  users: string;
  refreshTokens: string;
  loginAttempts: string;
}

export function getAuthKitTableNames(prefix = 'auth_'): AuthKitTableNames {
  return {
    users: `${prefix}users`,
    refreshTokens: `${prefix}refresh_tokens`,
    loginAttempts: `${prefix}login_attempts`,
  };
}
