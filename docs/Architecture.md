# Authentication Kit — Architecture

## 1. High-level architecture

```mermaid
flowchart LR
  Client --> API[NestJS Host App + AuthKitModule]
  API --> PG[(PostgreSQL)]
  API --> R[(Redis)]
  API -->|enqueue| Q[[BullMQ: mail queue]]
  Q --> W[Mail Worker]
  W --> MP[MailProvider: SMTP/SES/SendGrid/Resend]
  API -->|emit| EV[EventEmitter -> host listeners]
  R --- TH[Throttler / OTP / Lockout / Blacklist / Sessions]
```

## 2. Folder structure

```
Authentication/
├─ docs/
├─ src/auth-kit/
│  ├─ auth-kit.module.ts          # forRootAsync / forRoot
│  ├─ auth-kit.options.ts         # options interface, defaults, tokens
│  ├─ auth-kit.constants.ts       # injection tokens
│  ├─ config/                     # Joi schema, env mapping
│  ├─ auth/                       # controller, service, DTOs
│  ├─ users/                      # BaseUser entity, UsersService
│  ├─ tokens/                     # TokenService, KeyProvider, refresh repo, entity
│  ├─ otp/                        # OtpService
│  ├─ redis/                      # KeyValueStore iface, Redis + Memory impls
│  ├─ mail/                       # MailProvider iface, adapters, queue, worker, templates
│  ├─ security/                   # PasswordHasher, HIBP, captcha, lockout, csrf
│  ├─ sessions/                   # sessions service/controller
│  ├─ events/                     # event names + payloads
│  ├─ guards/                     # JwtAuthGuard, CsrfGuard
│  ├─ decorators/                 # @Public, @CurrentUser, @ApiAuthErrors
│  ├─ strategies/                 # passport-jwt access strategy
│  ├─ filters/ pipes/ interceptors/
│  ├─ errors/                     # AuthErrorCode, AuthException
│  ├─ i18n/
│  ├─ migrations/                 # exported, prefixed
│  └─ index.ts                    # public API
├─ example-app/                   # host app + e2e
├─ docker-compose.yml
└─ package.json (workspaces)
```

## 3. Dynamic module design

```ts
interface AuthKitOptions {
  tablePrefix?: string;                       // 'auth_'
  userEntity?: Type<BaseUser>;                // default BaseUser
  registerDto?: Type<BaseRegisterDto>;        // default BaseRegisterDto
  loginIdentifier?: 'email'|'username'|'phone';
  jwt: { alg?: 'HS256'|'RS256'; accessSecret?: string; refreshSecret?: string;
         keys?: { kid: string; privateKey?: string; publicKey: string; active?: boolean }[];
         accessTtl?: string; refreshTtl?: string; issuer: string; audience: string };
  delivery?: { mode: 'body'|'cookie'; cookie?: { domain?; secure?; sameSite?; name? } };
  password?: { minLength?; maxLength?; hash?: Argon2Params };
  otp?: { length?: 6; ttlSeconds?: 600; maxAttempts?: 5; resendCooldownSeconds?: 60; pepper: string };
  lockout?: { maxAttempts?: 5; windowSeconds?: 900; lockSeconds?: 900 };
  throttle?: Record<RouteKey,{ ttl: number; limit: number }>;
  redis?: { url?: string; client?: Redis; fallback?: 'memory' | 'none' };
  mail: { provider: Type<MailProvider> | MailProvider; from: string; worker?: 'inline'|'standalone'|'off';
          attempts?: 5; backoffMs?: 2000; removeOnComplete?; removeOnFail?; appName; frontendUrls: {...} };
  features?: Partial<FeatureFlags>;
  hooks?: { onRegister?: (user, dto) => Promise<void> };
  swagger?: { enabled?: boolean };
  seed?: { adminEmail?; adminPassword? };
}
```
- Defaults merged in `auth-kit.options.ts` (`DEFAULT_OPTIONS`); `forRootAsync({imports, inject, useFactory})` resolves, validates via Joi, provides `AUTH_KIT_OPTIONS`.
- **Injection tokens:** `AUTH_KIT_OPTIONS`, `AUTH_USER_ENTITY`, `AUTH_REGISTER_DTO`, `AUTH_MAIL_PROVIDER`, `AUTH_KV_STORE`, `AUTH_CAPTCHA_VERIFIER`, `AUTH_KEY_PROVIDER`.
- Exports: `AuthKitModule`, `JwtAuthGuard`, `@Public`, `@CurrentUser`, `UsersService`, events, entities, migrations, `MailProvider`.

## 4. User extension strategy
1. **Entity:** kit ships `BaseUser` (`@Entity()` NOT registered by itself) with columns required by the kit. Host defines `class AppUser extends BaseUser { @Column() companyId }` decorated `@Entity({ name: 'auth_users' })` (same table) and passes `userEntity: AppUser`. The kit registers `TypeOrmModule.forFeature([userEntity])`; all kit services inject `Repository<BaseUser>` via `@InjectRepository`-free token `AUTH_USER_REPOSITORY` (provided with `dataSource.getRepository(userEntity)`).
2. **Table name:** applied through `tablePrefix` with a `NamingStrategy` helper; `BaseUser` uses a decorator factory so subclasses inherit columns (TypeORM single table inheritance via class extension).
3. **DTO:** host `class AppRegisterDto extends BaseRegisterDto { @IsString() companyName }` passed as `registerDto`. Controller uses a **dynamically bound DTO** via a custom pipe resolving `AUTH_REGISTER_DTO`, and Swagger schema is patched at bootstrap (`ApiBody` type set by `registerSwagger(app)` helper).
4. **Mapping hook:** `hooks.onRegister(user, dto)` runs inside the registration transaction to copy extra DTO fields to the entity.
5. **Host migrations:** host owns migrations for its extra columns; kit migrations create only base columns. Documented in README.
6. **Constraints:** kit only reads/writes base columns; never `select *` into responses — `UserResponseDto` is whitelist-based and host may extend through `serializeUser` hook.

## 5. Database schema

```mermaid
erDiagram
  USERS ||--o{ REFRESH_TOKENS : has
  USERS ||--o{ LOGIN_ATTEMPTS : has
  USERS {
    uuid id PK
    citext email UK "normalized"
    varchar username UK "nullable"
    varchar phone UK "nullable"
    varchar password_hash
    boolean is_verified
    timestamptz verified_at
    timestamptz password_changed_at
    int token_version
    timestamptz created_at
    timestamptz updated_at
    timestamptz deleted_at "soft delete before purge"
  }
  REFRESH_TOKENS {
    uuid id PK "= session id"
    uuid user_id FK
    uuid family_id
    char64 token_hash UK
    uuid replaced_by
    varchar user_agent
    inet ip
    varchar device_fingerprint
    timestamptz expires_at
    timestamptz revoked_at
    varchar revoked_reason
    timestamptz last_used_at
    timestamptz created_at
  }
  LOGIN_ATTEMPTS {
    bigint id PK
    uuid user_id FK "nullable"
    varchar identifier_hash
    inet ip
    boolean success
    varchar user_agent
    timestamptz created_at
  }
```
Indexes: `users(email)` unique, partial unique on username/phone where not null; `refresh_tokens(token_hash)` unique, `(user_id, revoked_at)`, `(family_id)`, `(expires_at)`; `login_attempts(user_id, created_at)`, `(identifier_hash, created_at)`. FKs `ON DELETE CASCADE`. All table names prefixed (`auth_users`, `auth_refresh_tokens`, `auth_login_attempts`). Login attempts are pruned by the cleanup job (retention 90d).

## 6. Sequence diagrams

### Register + verify
```mermaid
sequenceDiagram
  Client->>API: POST /auth/register
  API->>API: validate, normalize, policy, HIBP?, captcha?
  API->>PG: insert user (is_verified=false) [skip if exists]
  API->>Redis: store HMAC(otp) TTL
  API->>BullMQ: job verify-account
  API-->>Client: 202 generic message
  BullMQ->>MailProvider: send OTP
  Client->>API: POST /auth/verify-account {email, otp}
  API->>Redis: check attempts, compare constant-time
  API->>PG: is_verified=true
  API->>Events: user.verified
  API->>BullMQ: welcome
  API-->>Client: 200
```

### Login
```mermaid
sequenceDiagram
  Client->>API: POST /auth/login
  API->>Redis: lockout check
  API->>PG: find user (or dummy)
  API->>API: argon2 verify (dummy hash if none)
  alt fail
    API->>Redis: incr failures
    API->>PG: login_attempts(success=false)
    API-->>Client: 401 AUTH_INVALID_CREDENTIALS
  else ok & verified
    API->>PG: insert refresh_token(hash, family)
    API->>Redis: session index add
    API->>Events: user.logged_in
    API-->>Client: tokens (body or cookies)
  end
```

### Refresh with rotation and reuse detection
```mermaid
sequenceDiagram
  Client->>API: POST /auth/refresh (RT)
  API->>API: verify signature
  API->>PG: lookup by SHA-256(RT) FOR UPDATE
  alt revoked/rotated (reuse)
    API->>PG: revoke all in family_id
    API->>Redis: drop sessions
    API-->>Client: 401 AUTH_REFRESH_REUSED
  else valid
    API->>PG: mark old rotated, insert new (same family)
    API-->>Client: new AT + RT
  end
```

### Forgot + reset
```mermaid
sequenceDiagram
  Client->>API: POST /auth/forgot-password
  API->>Redis: cooldown check
  API->>BullMQ: reset-password job (only if user exists)
  API-->>Client: 202 generic
  Client->>API: POST /auth/reset-password {email, otp, newPassword}
  API->>Redis: verify OTP
  API->>PG: update hash, revoke all refresh tokens, token_version++
  API->>Events: password.reset
  API->>BullMQ: password-changed
  API-->>Client: 200
```

### Logout-all
```mermaid
sequenceDiagram
  Client->>API: POST /auth/logout-all (AT)
  API->>PG: revoke all user refresh tokens
  API->>Redis: blacklist current jti, clear session index
  API-->>Client: 204
```

## 7. Redis key design (prefix `ak:`)

| Key | Type | TTL | Shape |
|---|---|---|---|
| `ak:otp:{purpose}:{userId}` | hash | otp.ttl | `{hash, attempts, createdAt}` |
| `ak:otp:cooldown:{purpose}:{userId}` | string | 60s | `1` |
| `ak:otp:lock:{purpose}:{userId}` | string | 15m | `1` |
| `ak:lockout:fail:{identifierHash}` | counter | window | int |
| `ak:lockout:lock:{identifierHash}` | string | lockSeconds | `1` |
| `ak:bl:{jti}` | string | remaining AT life | `1` |
| `ak:sess:{userId}` | set | refreshTtl | session ids |
| `ak:throttle:*` | managed by throttler | per route | — |

## 8. BullMQ design
- Queue `mail` (name prefixable); job names: `verify-account`, `reset-password`, `welcome`, `password-changed`, `new-device-login`, `change-email`.
- Payload contains template key + locale + recipient + **no raw secrets except the OTP needed for the mail**; OTP payload TTL equals OTP TTL and jobs removed on completion.
- Defaults: attempts 5, exponential backoff 2s base; `removeOnComplete: {age: 3600, count: 1000}`, `removeOnFail: {age: 7d}`.
- Queue `maintenance`: repeatable `cleanup-tokens` (daily cron, configurable).
- Worker modes: `inline` (processor registered in app), `standalone` (`worker.ts` entry bootstraps same module with HTTP off), `off` (producer only).

## 9. Token design
| | Access | Refresh |
|---|---|---|
| Claims | sub, sid, jti, iss, aud, iat, exp | sub, sid, fid, jti, iss, aud, iat, exp |
| TTL | 15m | 7d |
| Signing | HS256 `accessSecret` / RS256 active `kid` | separate `refreshSecret` / separate key set |
| Storage (server) | optional Redis blacklist | SHA-256 hash in PG |
| Delivery | body, or httpOnly cookie `ak_at` | body, or httpOnly cookie `ak_rt` (path `/v1/auth/refresh`) |
RS256: JWT header carries `kid`; verification tries key by `kid`; retired keys stay verify-only until max TTL passes.

## 10. Error catalog and response format

Error body:
```json
{ "statusCode": 401, "code": "AUTH_INVALID_CREDENTIALS", "message": "…", "requestId": "…", "timestamp": "…", "details": [] }
```
Success body: `{ "data": …, "requestId": "…" }` for JSON responses.

| Code | HTTP |
|---|---|
| AUTH_VALIDATION_FAILED | 400 |
| AUTH_INVALID_CREDENTIALS | 401 |
| AUTH_ACCOUNT_NOT_VERIFIED | 403 |
| AUTH_ACCOUNT_LOCKED | 423 |
| AUTH_OTP_INVALID | 400 |
| AUTH_OTP_EXPIRED | 400 |
| AUTH_OTP_MAX_ATTEMPTS | 429 |
| AUTH_OTP_COOLDOWN | 429 |
| AUTH_TOKEN_MISSING | 401 |
| AUTH_TOKEN_INVALID | 401 |
| AUTH_TOKEN_EXPIRED | 401 |
| AUTH_TOKEN_REVOKED | 401 |
| AUTH_REFRESH_INVALID | 401 |
| AUTH_REFRESH_REUSED | 401 |
| AUTH_SESSION_NOT_FOUND | 404 |
| AUTH_EMAIL_TAKEN (only for authenticated change-email) | 409 |
| AUTH_EMAIL_DISPOSABLE | 400 |
| AUTH_PASSWORD_WEAK | 400 |
| AUTH_PASSWORD_BREACHED | 400 |
| AUTH_PASSWORD_INCORRECT | 400 |
| AUTH_CAPTCHA_FAILED | 400 |
| AUTH_CSRF_INVALID | 403 |
| AUTH_RATE_LIMITED | 429 |
| AUTH_INTERNAL_ERROR | 500 |

Register on an existing email returns the same 202 as success (anti-enumeration), so no `AUTH_EMAIL_TAKEN` there.

## 11. Configuration and environment variables

| Variable | Default | Notes |
|---|---|---|
| NODE_ENV | development | |
| DATABASE_URL | — | required |
| REDIS_URL | — | optional if `REDIS_FALLBACK=memory` (non-prod only) |
| JWT_ALG | HS256 | HS256 / RS256 |
| JWT_ACCESS_SECRET, JWT_REFRESH_SECRET | — | required for HS256, min 32 chars, different |
| JWT_KEYS_JSON / JWT_ACTIVE_KID | — | RS256 |
| JWT_ACCESS_TTL / JWT_REFRESH_TTL | 15m / 7d | |
| JWT_ISSUER / JWT_AUDIENCE | — | required |
| TOKEN_DELIVERY | body | body / cookie |
| COOKIE_DOMAIN, COOKIE_SECURE, COOKIE_SAMESITE | — / true / lax | |
| OTP_PEPPER | — | required |
| OTP_TTL_SECONDS, OTP_MAX_ATTEMPTS | 600 / 5 | |
| LOGIN_IDENTIFIER | email | |
| LOCKOUT_MAX_ATTEMPTS, LOCKOUT_SECONDS | 5 / 900 | |
| MAIL_PROVIDER, MAIL_FROM | smtp | + SMTP_*/SES_*/SENDGRID_API_KEY/RESEND_API_KEY |
| MAIL_WORKER_MODE | inline | |
| TABLE_PREFIX | auth_ | |
| TRUST_PROXY, CORS_ORIGINS | — | |
| FEATURE_* | see Requirements | |
| SWAGGER_ENABLED | true (false in prod) | |
| BULL_BOARD_ENABLED | false | |
| HIBP_ENABLED, CAPTCHA_PROVIDER, CAPTCHA_SECRET | off | |
| LOG_LEVEL | info | |

## 12. Packaging and distribution
- Primary: private npm package `@yourorg/auth-kit` (GitHub Packages / Verdaccio); `npm pack` verified in CI. Built to `dist/` with `.d.ts`; `files` limited to dist, migrations, README, CHANGELOG.
- Alternative: git submodule at `libs/auth-kit` with path alias (documented).
- Peer deps: `@nestjs/common|core|typeorm|config|jwt|passport|throttler|event-emitter|swagger|bullmq`, `typeorm`, `ioredis`, `bullmq`, `rxjs`. Direct deps: `argon2`, `joi`, `nestjs-pino`, `class-validator`, `class-transformer`.
- Semver with Conventional Commits → changelog; migrations changes are always minor/major with upgrade notes.

## 13. Key decisions (ADR)

| ADR | Decision | Why | Alternatives |
|---|---|---|---|
| 1 | argon2id | OWASP-recommended, memory-hard | bcrypt (72-byte limit, weaker vs GPUs) |
| 2 | Single kit-owned users table extended by subclass | Simple joins, easiest for host | Separate identities table (cleaner separation, more joins/complexity) |
| 3 | Refresh as hashed rows in PG with family IDs | Auditable, reuse detection | Redis-only (loses durability) |
| 4 | OTP HMAC with pepper in Redis | Short-lived data, TTL native | PG storage |
| 5 | HS256 default, RS256 optional | Simplicity vs microservice verification | RS256 only |
| 6 | Redis `KeyValueStore` abstraction w/ memory fallback | Dev/test ease | Mocking Redis |
| 7 | Anti-enumeration on register via uniform 202 | Security over UX | Explicit "email taken" |
| 8 | Prefixed tables + namespaced migrations | No host clashes | Separate schema |
| 9 | Joi config validation | Mature Nest integration | zod |
| 10 | BullMQ for mail | Retries, backoff, scale | Direct send / in-process emitter |
