export interface PasswordBreachChecker {
  assertNotBreached(password: string): Promise<void>;
}
