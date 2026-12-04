# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-04

### Added
- Foundation: `AuthKitModule.forRoot` / `forRootAsync`, Joi config validation, Pino logging with redaction, `KeyValueStore` (Redis + non-prod memory fallback), `AUTH_*` error catalog, global validation pipe, exception filter, response envelope, request IDs, and `/v1/health`.
- Core auth: `BaseUser`, `DefaultUser`, `UsersService`, `PasswordHasher` (argon2id + dummy-hash timing protection), `PasswordPolicyService`, `IdentifierNormalizer` (email, username, E.164 phone), `TokenService`, `JwtAuthGuard`, `@Public`, `@CurrentUser`, `register`, `login`, `me`, and dynamic user/DTO extension hooks.
- Verification: `OtpService` (HMAC-SHA256 + pepper, TTL, max attempts, cooldown, resend window), BullMQ `mail` queue & worker modes (`inline` | `standalone` | `off`), Handlebars `TemplateRenderer` (HTML + text, `templatesPath` override), `SmtpMailProvider`, `VerificationStrategy`, `verify-account`, and `resend-otp`.
- Sessions: `RefreshToken` entity & migration, transaction + row-lock rotation, configurable grace window, family revocation on reuse detection, active session cap, `refresh`, `logout`, `logout-all`, `sessions` list/revoke, cookie delivery mode, and repeatable token cleanup job.
- Recovery & account management: `forgot-password`, `reset-password`, `change-password`, `change-email`, `change-email/confirm`, GDPR soft-delete (`DELETE /v1/auth/account`), and batched `AccountPurgeService`.
- Protection: `@nestjs/throttler` with `KvThrottlerStorage`, `LockoutService` (`identifier + IP`, identifier backstop, per-IP), `CsrfGuard`, `applyAuthKitSecurity` (`helmet`, strict CORS, `trust proxy`), HIBP k-anonymity `PasswordBreachChecker`, `CaptchaVerifier` (`Turnstile`, `hCaptcha`), and `DisposableEmailService`.
- Events & extensibility: typed `AUTH_EVENTS`, `I18nService` (`en` + `hi` locales), `DeviceFingerprintService` + `new-device-login` emails, and `SesMailProvider`, `SendGridMailProvider`, `ResendMailProvider`.
- Tooling & packaging: `seedAdmin()`, optional Bull Board helper, GitHub Actions CI & release workflows, and `example-app/`.
