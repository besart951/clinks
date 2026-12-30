---
name: clinks-sync-table
description: Procedure for adding or changing a table that PowerSync replicates to the web app and Flutter, across migration, sync schema, generators, stream, write policy and tests. Use when a table, column or write rule must work offline on a client.
---

# Synced table

The short form is in [packages/sync-schema/AGENTS.md](../../../packages/sync-schema/AGENTS.md). All steps land in one
PR; a table that exists in only some of these places breaks a client at run time, not at build time.

## Steps

1. Migration, RLS and grants: [clinks-migration-rls](../clinks-migration-rls/SKILL.md). Add the table to the
   publication (`ALTER PUBLICATION powersync ADD TABLE …`).
2. Table entry in the matching domain file under `packages/sync-schema/src/tables/`, registered in
   `packages/sync-schema/src/tables.ts`: columns, `read` and `write` permissions, `audit` kind, `references` for
   foreign keys. Client column types and order come from `src/client-schema.ts`.
3. Generate, from the repository root. Never edit `powersync-schema.generated.ts` or `schema.g.dart` by hand.

   ```sh
   pnpm --filter @clinks/sync-schema generate
   node apps/mobile/tool/generate.mjs
   ```

4. Stream in `infra/powersync/sync-config.yaml`, filtered by the `tenant_id` claim, active membership and the read
   permission. A personal table is also filtered by the user.
5. Server write rules in `apps/api/src/services/sync/`: the policy in `policies.ts`, row validation in
   `validation.ts`. The writer locks the current row before it authorizes a change; cross-tenant references are
   rejected (`batch-references.ts`).
6. Web: a repository in `apps/web/src/lib/data` over the synced table, plus the demo twin in `apps/web/src/lib/demo`
   with the same rules. `apps/web/test/repository-contract.test.ts` holds both to one behaviour.
7. Flutter, if the app shows the table: a repository in `apps/mobile/lib/data/<Bereich>/` that describes its queries
   with `RecordSource`.
8. Tests: the mapping in `packages/sync-schema/test`, an integration test for an accepted write, for a write by a
   role without the right, and for a write into another tenant.

## Done when

```sh
pnpm --filter @clinks/sync-schema check
node apps/mobile/tool/generate.mjs --check
pnpm test:integration   # needs pnpm dev:services
```

All pass, and a stale revision is a conflict on both the demo and the SQLite implementation.
