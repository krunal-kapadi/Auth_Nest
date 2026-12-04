export type MailTemplateName =
  | 'verify-account'
  | 'reset-password'
  | 'welcome'
  | 'password-changed'
  | 'new-device-login'
  | 'change-email'
  | 'email-changed'
  | 'account-deleted';

export interface MailJobData {
  template: MailTemplateName;
  to: string;
  locale?: string;
  context: Record<string, unknown>;
}
