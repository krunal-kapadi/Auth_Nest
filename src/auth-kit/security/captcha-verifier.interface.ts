export interface CaptchaVerificationInput {
  token: string;
  ip?: string;
}

export interface CaptchaVerifier {
  verify(input: CaptchaVerificationInput): Promise<boolean>;
}
