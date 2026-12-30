---
name: clinks-migration-rls
description: Procedure for changing the PostgreSQL schema of CLinks with a new migration, row-level security, grants and the cross-tenant refusal test. Use when adding or altering a table, column, constraint, index, policy or grant in packages/db.
---

# Migration with row-level security

Read [packages/db/AGENTS.md](../../../packages/db/AGENTS.md) first. If web or Flutter must see the table offline,
continue with [clinks-sync-table](../clinks-sync-table/SKILL.md) in the same PR.

## Before writing SQL

- An applied migration is never edited. The fix for a wrong migration is the next file.
- CLinks is not live with customer data yet, so no compatibility layer for old shapes. Existing sign-in users must
  survive. If a change would lose or rewrite data on debi, stop and ask the owner.
- Secrets (password hashes, TOTP secrets, token hashes) go in the `auth` schema only.

## Steps

1. New file `packages/db/migrations/NNNN_name.sql` with the next free number (`ls packages/db/migrations | tail`).
2. A tenant table has, as in `0098_vacation_requests.sql`:
   - `id uuid PRIMARY KEY` (UUIDv7 from the app), `tenant_id uuid NOT NULL REFERENCES tenants ON DELETE CASCADE`,
     `revision integer NOT NULL DEFAULT 1`, `created_at`, `updated_at`
   - `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`
   - `CREATE POLICY tenant_scope … USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id())`
   - a `RESTRICTIVE` policy on top when rows are personal or bound to a right
   - `GRANT … TO clinks_app` with only the verbs the API needs; nothing on `auth` for PowerSync
3. A column with a fixed set gets a `CHECK`; the set itself is an `as const` array in `packages/domain`, and an
   integration test compares the two.
4. Keep `packages/db/src/schema/` and the registry `packages/db/src/schema.ts` in step with the SQL.
5. Apply locally: `pnpm dev:services && pnpm db:migrate`.
6. Tests in `packages/db/test/rls.test.ts`: the tenant sees its rows, another tenant is refused for read and for
   write, and no scope sees nothing. The test «isolates all tenant tables by RLS» must cover the new table.

## Done when

```sh
pnpm --filter @clinks/db check
pnpm --filter @clinks/db test:integration   # needs pnpm dev:services
```

Both pass and the PR names what happens to existing rows (nothing, backfilled, or reset).
