# packages/contracts — shapes shared by clients and the API

Zod schemas for requests and responses, the repository interfaces and the generated `openapi.json`. Depends on
`@clinks/domain` and `zod` only.

- One file or folder per subject under `src`, imported by subject (`@clinks/contracts/vacations`). No collection file.
- A schema describes a shape. A rule with a decision in it (who may, what is valid on which day) belongs in
  `packages/domain`; the schema may call it.
- A fixed set the domain already defines comes from its `as const` array (`z.enum(theArray)`), not from a second
  list here.
- Clients never send the fields in `serverFields` (`src/repository.ts`): `id`, `tenantId`, `revision`, `createdAt`,
  `updatedAt`. Use `Draft<T>` and `Patch<T>`.
- Writes carry the revision they are based on; a stale one is a conflict. `restore` never overwrites an existing row.
- Ask for the smallest interface: `RecordReader` to read, `Patchable` for an in-place field, the full `Repository`
  only where all of it is used.
- A change that old clients can still send (a new optional field) needs no coordination. Removing or renaming a
  field does: say in the PR what happens to the web build, the Flutter app and queued offline writes.
- `openapi.json` is generated. After changing a schema that a route uses, from the repository root:

  ```sh
  pnpm --filter @clinks/api openapi
  node apps/mobile/tool/generate.mjs
  ```

## Checks

```sh
pnpm --filter @clinks/contracts check
pnpm check:openapi
```

The full procedure for a route is the [clinks-api-endpoint](../../.agents/skills/clinks-api-endpoint/SKILL.md) skill.
