# Authentication Kit — Requirements (v1)

**Stack:** NestJS · TypeORM · PostgreSQL · Redis · BullMQ · JWT · Swagger (OpenAPI)

## 0. Confirmed decisions

| # | Decision | Choice |
|---|---|---|
| D1 | Password hashing | argon2id (bcrypt not supported in v1) |
| D2 | Token delivery | `body` (default) or `cookie`, config switch `tokens.delivery` |
| D3 | Signing | HS256 default; optional RS256 with `kid` rotation (`tokens.alg`) |
| D4 | Login identifier | configurable: `email` (default) / `username` / `phone` |
| D5 | Config validation | Joi |
| D6 | Distribution | Private npm package; git submodule documented as alternative |
| D7 | Repo layout | Single repo, npm workspaces: `src/auth-kit/`, `example-app/`, `docs/` |
| D8 | User table | Kit owns single `users` table; host extends the entity via a custom entity token |

## 1. Functional requirements

### 1.1 Endpoints (all under `/v1/auth`)

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | /auth/register | public | Create account, send verification OTP |
| POST | /auth/verify-account | public | email + OTP → mark verified |
| POST | /auth/resend-otp | public | Resend verification OTP (anti-enumeration) |
| POST | /auth/login | public | Returns access + refresh tokens |
| POST | /auth/refresh | refresh token | Rotate refresh token |
| POST | /auth/logout | access | Revoke current session (+ blacklist `jti` if enabled) |
| POST | /auth/logout-all | access | Revoke all sessions of user |
| POST | /auth/forgot-password | public | Send reset OTP (anti-enumeration) |
| POST | /auth/reset-password | public | email + OTP + new password; revokes all sessions |
| POST | /auth/change-password | access | Current + new password |
| GET | /auth/me | access | Current user profile |
| GET | /auth/sessions | access | List active sessions |
| DELETE | /auth/sessions/:id | access | Revoke one session |
| POST | /auth/change-email | access | Request email change (OTP to new address) |
| POST | /auth/change-email/confirm | access | Confirm new email with OTP |
| DELETE | /auth/account | access | Delete account (GDPR; requires password) |
| GET | /health | public | Liveness/readiness (db, redis) |

### 1.2 Tokens
- Access JWT: short-lived (default 15m), claims `sub, sid, jti, iat, exp, iss, aud`.
- Refresh token: long-lived (default 7d), **separate secret/keys**, opaque-to-client JWT with `sub, sid, fid, jti`.
- Only the **SHA-256 hash** of refresh tokens is stored in PostgreSQL.
- Rotate on every use; track `family_id`; reuse of a rotated token revokes the whole family.
- Optional access-token blacklist by `jti` in Redis (`features.accessBlacklist`).

### 1.3 Redis
- Hashed OTP with TTL, max attempts, lockout.
- Rate limiting via `@nestjs/throttler` with Redis storage adapter; stricter per-route limits.
- Login lockout after N failed attempts.
- Active session index per user.
- In-memory fallback store (dev/test) behind the same `KeyValueStore` interface.

### 1.4 BullMQ
- Queue `mail`; job types: `verify-account`, `reset-password`, `welcome`, `password-changed`, `new-device-login` (+ `change-email` for D-email-change).
- Retries with exponential backoff; retention (`removeOnComplete`/`removeOnFail`) configurable.
- Worker runs in-process or as a separate process (`mail.worker.mode`: `inline` | `standalone` | `off`).
- Scheduled repeatable job `maintenance:cleanup-tokens` purges expired/revoked refresh tokens.

### 1.5 Reusability (most important)
- `AuthKitModule.forRootAsync({...})` dynamic module.
- User extension: host supplies custom entity (`userEntity`) and register DTO extension (`registerDto` + `onRegister` hook) without forking.
- Configurable login identifier.
- `MailProvider` interface; adapters: SMTP, SES, SendGrid, Resend.
- Events (`@nestjs/event-emitter`): `user.registered`, `user.verified`, `user.logged_in`, `password.reset`, `password.changed`.
- Feature flags: `emailVerification`, `cookieMode`, `lockout`, `breachedPasswordCheck`, `captcha`, `accessBlacklist`, `disposableEmailBlock`, `newDeviceEmail`.
- Table-name prefix option (default `auth_`); exported migrations namespaced so they do not clash with host migrations.
- Peer dependencies (Nest, TypeORM, Redis clients), semver, CHANGELOG.

## 2. Non-functional requirements
- Machine-readable error codes (catalog in Architecture.md §9).
- Swagger on every route (bearer auth, shared response/error DTOs, disable in production via `swagger.enabled`).
- Structured logging (pino) with request IDs and redaction (`password`, `otp`, `token`, `authorization`, `cookie`).
- i18n-ready emails and error messages (`nestjs-i18n`, default `en`).
- Config validation at startup (@nestjs/config + Joi); fail fast.
- Health endpoint; optional Bull Board (`bullBoard.enabled`, protected).
- Docker Compose: Postgres, Redis, app, MailHog.
- Tests: unit (token, otp, auth services); e2e (register→verify→login→refresh→logout; forgot→reset).
- Seed script for first admin (`is_admin`-free: a plain user flagged via `seed` config; RBAC is v2).
- `example-app/` shows integration and is the e2e host.
- Integration README: install, `forRootAsync`, extending User, custom MailProvider.

## 3. Security requirements
- argon2id hashing; password policy (min length 10, configurable; max 128); optional HIBP k-anonymity check.
- Anti-enumeration on forgot-password, resend-otp, register (uniform response and comparable timing).
- Timing protection on login (dummy hash for unknown identifiers).
- OTP via `crypto.randomInt`, stored hashed (HMAC-SHA256 with server pepper), single-use, constant-time compare.
- Optional RS256 with `kid` rotation (JWKS-style key set in config).
- CSRF protection in cookie mode (double-submit token + SameSite).
- helmet, strict CORS, trust-proxy config, `Cache-Control: no-store` on auth routes.
- Email normalization (trim, lowercase, NFKC), optional disposable-domain blocking, captcha hook (`CaptchaVerifier` interface).
- Unverified users cannot log in (when `emailVerification` on); password reset revokes all sessions.

## 4. Out of scope for v1 (v2 backlog)
RBAC with permissions, 2FA (TOTP), social login (Google/GitHub), session management UI, full audit logs.
(v1 keeps only a minimal `login_attempts` table for lockout/new-device detection.)

## 5. Minimum viable v1 scope
Phases 1–5 + rate limiting/lockout/helmet from Phase 6 + minimal tests and README. HIBP, captcha, RS256, Bull Board, i18n polish, extra mail adapters (beyond SMTP) can ship in v1.1 if time-constrained.

## 6. Definition of Done for v1
- [ ] All endpoints in §1.1 implemented, documented in Swagger, error-coded.
- [ ] Refresh rotation + reuse detection proven by e2e test.
- [ ] No secret/OTP/token in logs or DB in plaintext (verified by tests/grep).
- [ ] Unit coverage ≥ 80% on services; both e2e flows green in CI.
- [ ] `synchronize: false`; migrations apply and revert cleanly on a fresh DB and on a host DB with other tables.
- [ ] `example-app` runs via `docker compose up`, with MailHog receiving mails.
- [ ] User extension demonstrated in `example-app` (extra column + DTO field).
- [ ] README, CHANGELOG, semver 1.0.0 tag, package installable via `npm pack`.
- [ ] Lint, type-check (strict) and tests pass in CI.
