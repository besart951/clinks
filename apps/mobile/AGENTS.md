# apps/mobile — Flutter client

Android and iOS app on the Hono API and PowerSync, with an encrypted local database. Setup, pairing and operation are
in the [README](README.md) (German). Rules for changing it:

## Layers

| Folder                    | Holds                                                                       | May not                                |
| ------------------------- | --------------------------------------------------------------------------- | -------------------------------------- |
| `lib/domain/`             | Rules and immutable values per subject                                      | import Flutter, a database or a plugin |
| `lib/data/<Bereich>/`     | Interfaces, local and remote repositories, mapping of API and database rows | be imported by another subject's view  |
| `lib/data/local/`         | PowerSync schema, encrypted database, transactions                          | take a tenant id from a caller         |
| `lib/data/workspace/`     | Connection, access, table subscriptions (`WorkspaceTables`)                 | –                                      |
| `lib/features/<Bereich>/` | Views and view models; entry points in `workspace/pages.dart`               | open the database or call the API      |
| `lib/platform/`           | Camera, document scanner, contact links, speech recognition                 | hold business rules                    |

`lib/main.dart` and `lib/backend.dart` choose the implementations. A view receives only the operations it needs.
`scripts/ci/mobile-architecture.test.mjs` (in `pnpm verify`) fails on an import across these layers, on a device
library reached indirectly from a rule, and on an import cycle.

## Rules

- The API decides. The app may show the same error early and keep a draft; after an offline period the upload is
  checked again with current rights.
- Tenant id and validity come from the active workspace (`WorkspaceConnection`), never from a parameter. A late
  response for a previous session or tenant is discarded; write the test for it (see `test/session_test.dart`).
- A repository describes its local queries with `RecordSource`; the local store checks them against the schema and
  limits them to the active tenant.
- Texts come from `lib/l10n/strings.g.dart`. Add a key with the
  [clinks-i18n](../../.agents/skills/clinks-i18n/SKILL.md) skill; no string literal in a widget.
- Never edit a `*.g.dart` file. They come from `node apps/mobile/tool/generate.mjs` (API models, permissions, money
  and vital limits, work time, texts, sync schema, shared test cases). After changing an API route, run
  `pnpm --filter @clinks/api openapi` first.
- A rule that also exists in `packages/domain` is not rewritten by hand: extend the generator
  (`tool/domain-fixtures.mjs`, `tool/vitals.mjs`) so both sides run the same cases.
- Push texts carry no patient data, chat content or links. Secrets stay on the server.
- Synthetic data only, in tests, fixtures and screenshots.

## Checks

From the repository root, then in `apps/mobile`:

```sh
node apps/mobile/tool/generate.mjs --check
node --test scripts/ci/mobile-architecture.test.mjs
cd apps/mobile && dart analyze --fatal-infos && flutter analyze && flutter test
flutter test test/<file>_test.dart     # one file while working
```

Flutter is not part of `pnpm verify` beyond the generator and the architecture test. If Flutter is not installed where
you run, say so in the PR instead of reporting the Dart checks as passed.
