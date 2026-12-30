---
name: clinks-api-endpoint
description: Procedure for adding or changing a Hono route in apps/api, from the Zod contract to OpenAPI and the Dart models. Use when a request, a response, a status code, a permission or an API error changes, or when a client needs a new server action.
---

# API endpoint

Read [apps/api/AGENTS.md](../../../apps/api/AGENTS.md) and [packages/contracts/AGENTS.md](../../../packages/contracts/AGENTS.md)
first. A change to a synced table's writes is not a route: use [clinks-sync-table](../clinks-sync-table/SKILL.md).

## Decide the owner of each line

| The line…                                              | belongs in                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| describes the shape of the request or response         | `packages/contracts/src/<subject>.ts` (Zod)                  |
| is true without a database, a clock or a request       | `packages/domain/src/<subject>` with a Vitest test           |
| checks a right, spans tables or writes an audit entry  | `apps/api/src/services/<domain>`                             |
| talks to a provider (mail, S3, Stripe, SMS)            | `apps/api/src/adapters`, behind a port in `services/ports`   |
| reads a header, a cookie or a path parameter           | `apps/api/src/routes`, `apps/api/src/http`                   |
| chooses which implementation runs                      | `apps/api/src/composition`                                   |

## Steps

1. Contract: add or change the schema in `packages/contracts/src`. Server-owned fields (`serverFields` in
   `repository.ts`) never appear in a request.
2. Service: write the use case in `apps/api/src/services/<domain>`. Tenant data only inside
   `inScope(db, { tenantId, userId }, tx => …)`; the audit entry goes in the same transaction. A failure is
   `new ApiError(status, 'error.…', fields?)` with a catalog key ([clinks-i18n](../clinks-i18n/SKILL.md)).
3. Composition: expose the operation in `apps/api/src/composition`. A service takes only what it uses (`Pick`,
   `WithConfig`, `WithSecrets`).
4. Route: keep it thin, as in `apps/api/src/routes/vacations.ts`: `route({ method, path, tags, request, responses })`,
   then one call into the injected operation. Ask for the operations by name with `RouteDeps<'…'>`.
5. Generated files, in this order, from the repository root:

   ```sh
   pnpm --filter @clinks/api openapi
   node apps/mobile/tool/generate.mjs
   ```

6. Tests: a unit test for a pure rule, and an integration test in `apps/api/test/integration` (fresh database per
   file through `harness.ts`). An auth or tenant rule is not tested until the refusal is: another tenant, a role
   without the right, an expired or revoked token. Two writers on one row: see `concurrent-write.ts`.
7. Clients: the web app reaches the route through a service interface in `apps/web/src/lib/data` with a remote
   implementation and a demo twin of the same shape. No `fetch` in a screen and no `client ? remote : demo` branch.

## Done when

```sh
pnpm check:openapi
node apps/mobile/tool/generate.mjs --check
pnpm --filter @clinks/api check
pnpm --filter @clinks/api exec vitest run --project integration test/integration/<file>.test.ts   # needs pnpm dev:services
```

All four pass, the refusal test exists, and no hand-written message leaves the API.
