# Authentication Kit — Rules

Binding for Antigravity and every developer. If a rule conflicts with a task, **ask** — do not assume.

## 1. Coding standards
- TypeScript `strict: true` (+ `noImplicitAny`, `noUncheckedIndexedAccess`); **no `any`** (use `unknown` + narrowing).
- ESLint (typescript-eslint, no-floating-promises) + Prettier; CI fails on warnings.
- Naming: files `kebab-case.type.ts`; classes `PascalCase`; vars/functions `camelCase`; constants `UPPER_SNAKE`; DB columns `snake_case`; error codes `AUTH_*`; injection tokens `AUTH_*`.
- Dependency injection only: no `new Service()`, no static singletons, no `process.env` outside the config module.
- Small functions, no dead code, comments explain *why*.

## 2. Security rules
- Never log secrets, passwords, OTPs, tokens, cookies or auth headers (pino redaction enforced + test).
- Never store raw refresh tokens or OTPs (SHA-256 / HMAC only).
- Secrets only from env; none in repo, fixtures, Docker images or Swagger examples.
- `synchronize: false` always; schema changes via migrations only.
- All inputs validated by DTOs; global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Constant-time comparisons for secrets; `crypto.randomInt` for OTPs; no `Math.random`.
- Anti-enumeration responses must be uniform in body, status and (approximately) timing.
- Parameterized queries only (no string-built SQL).

## 3. API rules
- Consistent success/error envelope (Architecture §10); every failure carries an `AUTH_*` code.
- Every route has Swagger decorators (`@ApiTags`, `@ApiOperation`, responses incl. shared error DTOs, `@ApiBearerAuth` where needed).
- URI versioning (`/v1`); breaking changes require a new version.
- Auth routes send `Cache-Control: no-store`.
- Error messages are i18n keys; never leak internals or stack traces.

## 4. Architecture rules
- Thin controllers (parse, call service, map response); logic in services.
- No host-app-specific code or names in `src/auth-kit/`; host customization via options, hooks, tokens, events.
- Every tunable value (TTLs, limits, names, flags) comes from options with a documented default; no magic numbers.
- Kit depends on interfaces (`MailProvider`, `KeyValueStore`, `CaptchaVerifier`), not concrete vendors.
- Public API only via `src/auth-kit/index.ts`.

## 5. Git rules
- Branches: `phase/<n>-<slug>` for phases; `feat/…`, `fix/…`, `docs/…`, `chore/…` otherwise. One phase per branch.
- Conventional Commits (`feat(auth): …`), imperative, ≤72 chars subject.
- Small, reviewable PRs; no unrelated changes; squash merge after approval.
- No force-push to `main`; no committed `.env`.

## 6. Testing rules
- Coverage targets: ≥80% lines/branches for services, ≥90% for `tokens`, `otp`, `security`.
- A phase is not done until its listed tests exist and pass, along with lint and type-check.
- Bug fix → regression test first.
- e2e uses real Postgres/Redis via Docker (or memory store where documented); no sleeping—use fake timers.

## 7. Dependency rules
- Every new package needs a written justification (what, why, alternatives) in the PR/phase notes and my approval.
- Pin exact versions (no `^`/`~`); peer-dependency ranges are the exception.
- Check maintenance (recent release, open issues), licence (MIT/Apache/BSD/ISC only), and `npm audit`.

## 8. Workflow rules
- Work **one phase at a time** and **stop for my approval** at the end of each phase.
- Do not skip ahead or add features that are not in the docs.
- If a requirement is unclear or a decision is needed, **ask instead of assuming**.
- Update the docs whenever a decision changes, in the same PR, and tell me.
- At each phase end report: done items, tests run + results, deviations, open questions.
