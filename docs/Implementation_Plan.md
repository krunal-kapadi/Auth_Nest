# Authentication Kit — Implementation Plan

Each phase = one branch `phase/<n>-<slug>`, ends with my approval (see Rules.md §8).

## Dependency graph

```mermaid
flowchart TD
  P1[1 Foundation] --> P2[2 Core auth]
  P2 --> P3[3 Verification]
  P2 --> P4[4 Sessions]
  P3 --> P5[5 Recovery & account]
  P4 --> P5
  P3 --> P6[6 Protection]
  P4 --> P6
  P5 --> P7[7 Events & extensibility]
  P6 --> P7
  P7 --> P8[8 Docs & tests]
  P8 --> P9[9 Packaging]
```

## Minimum viable v1
Phases 1–5, plus from Phase 6: rate limiting, lockout, helmet, anti-enumeration; basic unit + e2e tests, `example-app`, README. Deferrable to v1.1: HIBP, captcha, RS256/`kid`, Bull Board, i18n beyond `en`, SES/SendGrid/Resend adapters.

---

## Phase 1 — Foundation
**Goal:** runnable skeleton with infra, config, errors, logging.
**Tasks**
- [ ] npm workspaces, strict tsconfig, ESLint, Prettier, Husky + commitlint
- [ ] `AuthKitModule` skeleton with `forRootAsync`, options + defaults, injection tokens
- [ ] Joi config validation (fail-fast)
- [ ] TypeORM setup, `synchronize:false`, migration tooling, prefix naming strategy
- [ ] `KeyValueStore` interface; Redis (ioredis) + in-memory implementations
- [ ] Global ValidationPipe, exception filter, response interceptor, request-ID middleware
- [ ] `AuthErrorCode` catalog + `AuthException`
- [ ] pino logging with redaction
- [ ] Docker Compose (Postgres, Redis, MailHog, app), health endpoint
**Files:** `src/auth-kit/{config,redis,errors,filters,pipes,interceptors}`, `example-app/`, `docker-compose.yml`
**Deliverables:** `docker compose up` boots app; `/health` ok.
**Tests:** unit for config validation, memory store, filter, redaction.
**Acceptance:** lint/type/test green; invalid env stops boot with clear message; migration run/revert works.
**Risks:** TypeORM prefix handling with host naming strategies; Redis fallback masking prod misconfig (block in production).
**Confirm before start:** Node/NestJS versions (rec. Node 20 LTS, Nest 10), package name/scope, pino vs Nest Logger OK, ESLint flat config.

## Phase 2 — Core auth
**Goal:** register, login, `/me` with extensible user.
**Tasks**
- [ ] `BaseUser` entity + migration; `userEntity` token + `AUTH_USER_REPOSITORY`
- [ ] Dynamic register DTO + `onRegister` hook; Swagger patching helper
- [ ] `PasswordHasher` (argon2id), password policy, email normalization
- [ ] `POST /auth/register` (uniform 202), `POST /auth/login` with dummy-hash timing protection
- [ ] `TokenService` (access JWT, HS256), `JwtAuthGuard`, `@Public`, `@CurrentUser`, `GET /auth/me`
- [ ] Configurable login identifier
**Files:** `users/`, `auth/`, `tokens/`, `security/`, `guards/`, `decorators/`, `strategies/`, `migrations/`
**Deliverables:** register + login (unverified allowed only when `emailVerification=false`) + me.
**Tests:** unit: hasher, token, auth service; e2e: register→login→me with extended user in example-app.
**Acceptance:** extension demo works without kit edits; no plaintext password anywhere; timing test shows no significant gap.
**Risks:** DTO extension + Swagger typing; unique race conditions (handle DB unique violation).
**Confirm:** password policy defaults, username/phone format rules, soft-delete behaviour, API response envelope.

## Phase 3 — Verification
**Goal:** OTP and mail pipeline.
**Tasks**
- [ ] `OtpService` (randomInt, HMAC+pepper, TTL, attempts, lockout, cooldown, single-use)
- [ ] BullMQ `mail` queue, producer, processor, retry/backoff/retention, worker modes
- [ ] `MailProvider` interface + SMTP adapter + template renderer (i18n-ready)
- [ ] `POST /auth/verify-account`, `POST /auth/resend-otp`; login blocks unverified
**Deliverables:** verification mail visible in MailHog.
**Tests:** unit otp service; e2e register→verify (MailHog/mocked provider); worker retry test.
**Acceptance:** OTP never in logs/DB plaintext; expired/used/max-attempt cases return correct codes.
**Risks:** OTP inside job payload (mitigate: short removal, redaction); worker/app config drift.
**Confirm:** OTP length/TTL, template engine (rec. Handlebars), email-link vs OTP-only.

## Phase 4 — Sessions
**Goal:** refresh rotation and session control.
**Tasks**
- [ ] `RefreshToken` entity + migration, hash storage, `family_id`
- [ ] Separate refresh secret; `POST /auth/refresh` rotation + reuse detection (transaction, row lock)
- [ ] `logout`, `logout-all`, optional access blacklist
- [ ] `GET /auth/sessions`, `DELETE /auth/sessions/:id`, Redis session index
- [ ] Cookie delivery mode (tokens only; CSRF in Phase 6)
- [ ] Repeatable cleanup job
**Tests:** unit token rotation; e2e refresh, reuse → family revoked, logout-all; cleanup job test.
**Acceptance:** concurrent refresh race handled; reused token → `AUTH_REFRESH_REUSED`.
**Risks:** race on concurrent refresh from legit clients (grace window option); cookie paths.
**Confirm:** grace window for concurrent refresh (rec. 0–10s configurable, default 0), max sessions per user.

## Phase 5 — Recovery and account management
**Tasks**
- [ ] `forgot-password` (uniform), `reset-password` (revokes all sessions), `password-changed` mail
- [ ] `change-password` (current password check, revoke other sessions)
- [ ] `change-email` + `change-email/confirm` (OTP to new address)
- [ ] `DELETE /auth/account` (password re-auth, soft delete → purge job, anonymize, revoke all)
**Tests:** e2e forgot→reset; unit services; account deletion cascade.
**Acceptance:** old tokens unusable after reset; enumeration responses indistinguishable.
**Risks:** GDPR scope (host data owned by app → emit `user.deleted` event; add to event list).
**Confirm:** hard vs soft delete + grace period, whether change-email requires password.

## Phase 6 — Protection
**Tasks**
- [ ] Throttler + Redis storage, per-route limits
- [ ] Login lockout + `login_attempts` table
- [ ] helmet, strict CORS, trust proxy, `no-store`
- [ ] CSRF (cookie mode: double-submit)
- [ ] Anti-enumeration audit across endpoints
- [ ] Optional HIBP (k-anonymity), `CaptchaVerifier` hook, disposable-email block
**Tests:** e2e rate limit, lockout, CSRF; unit HIBP (mocked), captcha.
**Acceptance:** limits enforced across instances (Redis); CSRF blocks forged cookie requests.
**Risks:** lockout DoS on victim accounts (lock by identifier+IP option); HIBP outage (fail-open configurable).
**Confirm:** lockout strategy, HIBP fail-open vs closed, captcha provider (rec. Turnstile/hCaptcha adapters).

## Phase 7 — Events and extensibility
**Tasks**
- [ ] Event emitter with typed payloads (5 required + `user.deleted`)
- [ ] Feature flag wiring, validated
- [ ] i18n (`nestjs-i18n`) for errors + emails, `en` default
- [ ] Login history, new-device detection + `new-device-login` email
- [ ] Additional mail adapters (SES, SendGrid, Resend)
**Tests:** event emission tests, flag matrix tests, adapter unit tests (mocked SDK).
**Acceptance:** each flag off/on verified; listeners receive payloads without secrets.
**Confirm:** device-fingerprint definition (UA+IP-range), supported locales.

## Phase 8 — Docs and tests
**Tasks**
- [ ] Swagger polish (shared DTOs, examples, bearer, prod toggle)
- [ ] Fill coverage gaps to targets; both e2e flows in CI
- [ ] Complete `example-app/`, Bull Board option
- [ ] Seed script for first admin
- [ ] Security checklist run (log grep for secrets, `npm audit`)
**Acceptance:** coverage targets met; CI green; Definition of Done items in Requirements §6 covered except packaging.
**Confirm:** CI provider, seed behaviour (idempotent, env-driven password).

## Phase 9 — Packaging
**Tasks**
- [ ] Build config (`dist`, d.ts, exports map), peer deps
- [ ] Migrations export + docs for host registration
- [ ] README (install, `forRootAsync`, extend User, custom MailProvider), upgrade guide
- [ ] CHANGELOG, semver `1.0.0`, release workflow
- [ ] Private registry publish **or** submodule setup; verify in a clean consumer project via `npm pack`
**Acceptance:** fresh project integrates in <30 min following README only.
**Risks:** peer-dep version conflicts; entity duplicates across copies of TypeORM.
**Confirm:** registry (GitHub Packages / Verdaccio / other), package scope name, licence.
