# packages/sync-schema — synced tables

`src/tables.ts` assembles the domain definitions in `src/tables/` in the order used by clients. The client column types and order come from `src/client-schema.ts`. The generated outputs are
`src/powersync-schema.generated.ts` and `apps/mobile/lib/data/local/schema.g.dart`. Never edit either by hand.

Adding a synced table takes all of these in one PR:

1. A migration in `packages/db/migrations` (columns, RLS, grants — see `packages/db/AGENTS.md`).
2. An entry in the matching `src/tables/` domain, registered in `src/tables.ts` (columns, `read`/`write` permissions, `audit` kind, `references` for foreign keys).
3. Run `pnpm --filter @clinks/sync-schema generate` and `node apps/mobile/tool/generate.mjs` from the repository root. CI checks both with `--check`.
4. A stream in `infra/powersync/sync-config.yaml` filtered by the `tenant_id` claim, active membership and the
   read permission.
5. The write policy and validation in `apps/api/src/services/sync/` (`policies.ts` and `validation.ts`).
6. Tests: mapping in `test/`, an integration test for writes and the cross-tenant refusal.
