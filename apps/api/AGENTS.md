# apps/api — Hono API

Hono 4 on Node with `@hono/zod-openapi`. Owns sign-in, tenants, invitations, tokens and every write.

- Routes are thin: validate with Zod from `@clinks/contracts`, call the injected operations from `src/composition`, return the DTO.
  Business rules (permissions, validation, numbering, audit) live in `src/services/<domain>`. Use `RouteDeps` in the
  HTTP layer and select only the service dependencies a use case needs with `Pick`, `WithConfig` and `WithSecrets`.
- `src/adapters` implements infrastructure ports from `src/services/ports`. Assemble use cases in `src/composition`.
  Keep HTTP parsing and cookies in `src/routes` and `src/http`, and timers and shutdown in `src/runtime`.
- Tenant data only inside `inScope(db, { tenantId, userId }, tx => …)` from `@clinks/db`; write an audit entry in
  the same transaction (`services/audit.ts`). The connection role is `clinks_api`; never use the owner URL here.
- Failures are `new ApiError(status, 'error.…', fields?)` (`src/errors.ts`) with a catalog key; the error handler
  localizes it. Never return hand-written messages. Unknown errors become `error.internal`.
- Tokens: EdDSA access JWT (15 min) with `sub`, `tenant_id`, `role`, `sid`; refresh token as HttpOnly cookie on
  `/auth`, stored hashed, rotated on use. Keys come from env (`pnpm --filter @clinks/api keys`); outside production
  an ephemeral key with a unique key id is created per start. Secrets only in `apps/api/.env`.
- Crypto only through `jose`, `@node-rs/argon2`, `@oslojs/otp`; no hand-rolled crypto.
- Reads of health data are not audited by a route (the app reads its local database): the device reports that a
  patient's or client's file was opened (`POST /parties/opened`, `RecordAccess`), one `party.opened` entry per person
  and file in half an hour.
- The web app's error log (`ClientErrors`, `auth.client_errors`): `POST /client-errors` is public, limited per
  address and cut to size; a fault seen for the first time is also logged as `{"event":"client.error"}`.
  `GET /platform/client-errors` is for super administrators.
- Rate limits: `await enforceRateLimit(services.limiter, '<endpoint>:<subject>', limit)`. They are counted in
  Postgres (`PostgresRateLimiter`, `auth.rate_limits`) on connections of their own, so every instance counts together.
- Sync writes (`POST /sync/write`, `services/sync/service.ts`) apply one client transaction atomically. Table policies
  live in `services/sync/policies.ts` and row validation in `services/sync/validation.ts`. The operation writer locks the current row before authorizing a change. The API rejects cross-tenant
  references and returns 409 for a duplicate ID owned by another tenant.
- After changing a route or contract run `pnpm --filter @clinks/api openapi` (CI checks
  `packages/contracts/openapi.json`).

## Tests

- `test/unit` (Vitest, no DB) and `test/integration` (real Postgres, one fresh DB per file via `harness.ts`).
- Every auth or tenant rule gets an integration test, including the refusal: cross-tenant read/write, expired,
  tampered and revoked tokens. Run `pnpm test:integration` (needs `pnpm dev:services`).
