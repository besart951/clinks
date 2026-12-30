# AGENTS.md

CLinks: Swiss multi-tenant SaaS (contacts, calendar, tasks, mail, finance with QR bills, Physio, Spitex) built as a
local-first static SvelteKit SPA, a Hono API and PostgreSQL with row-level security, synced through PowerSync.
This file is for every coding agent (Codex, Claude, Cursor, Copilot, Gemini, …). The nearest `AGENTS.md` to the file
you edit adds rules for that folder; read it too.

See the [architecture guide](docs/architecture.md) for domain ownership, client adapters and verification.

## Commands

Node 26, pnpm 12.21 (corepack), Docker. Run from the repo root.

```sh
pnpm install
pnpm dev:services        # Postgres 18, PowerSync, RustFS (S3), Mailpit
pnpm db:migrate          # apply packages/db/migrations
pnpm dev:api             # API on :8787
pnpm dev                 # web on :5176, mock backend; prefix VITE_API_URL=http://localhost:8787 for the real API
pnpm verify              # format, lint, translations, OpenAPI, types, unit tests, build, agent docs — must pass before every PR
pnpm test:integration    # API + DB against real Postgres (needs dev:services)
node apps/mobile/tool/generate.mjs --check   # Dart models, translations, schema and domain fixtures
(cd apps/mobile && dart analyze --fatal-infos && flutter analyze && flutter test)
pnpm test:e2e            # Playwright on the mock
pnpm --filter @clinks/web test:e2e:remote   # Playwright against the API (needs dev:services + dev:api)
pnpm format              # Prettier write
pnpm build:artifact      # UI prototype as one HTML file on the mock: apps/web/build-artifact/index.html
pnpm ops:check -- --config-dir /etc/clinks   # go-live preflight of the private env files and services (German output)
```

## Map

| Path                    | What                                                                   | Rules                                                            |
| ----------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `apps/web`              | SvelteKit 3 static SPA (Svelte 5, Tailwind 4), mock API, sync client   | [apps/web/AGENTS.md](apps/web/AGENTS.md)                         |
| `apps/api`              | Hono API: auth, tenants, `/sync/write`, OpenAPI                        | [apps/api/AGENTS.md](apps/api/AGENTS.md)                         |
| `apps/mobile`           | Flutter client, encrypted local store and device integrations          | [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md)                   |
| `apps/desktop`          | Tauri shell for the web build                                          | [apps/desktop/README.md](apps/desktop/README.md)                 |
| `apps/collab`           | Collaboration server with room permissions and persistence             | [apps/collab/AGENTS.md](apps/collab/AGENTS.md)                   |
| `packages/db`           | Kysely, SQL migrations, RLS, `inScope`                                 | [packages/db/AGENTS.md](packages/db/AGENTS.md)                   |
| `packages/sync-schema`  | The synced tables; generates the TypeScript and Dart PowerSync schemas | [packages/sync-schema/AGENTS.md](packages/sync-schema/AGENTS.md) |
| `packages/domain`       | Pure rules and types, imports nothing                                  | [packages/domain/AGENTS.md](packages/domain/AGENTS.md)           |
| `packages/contracts`    | Zod schemas, repository interfaces, generated `openapi.json`           | [packages/contracts/AGENTS.md](packages/contracts/AGENTS.md)     |
| `packages/pdf`          | Shared fonts, text layout, units and tabular reports                   | –                                                                |
| `packages/contract-pdf` | Contract pages, form fields and signatures                             | –                                                                |
| `packages/invoice-pdf`  | Invoice pages, PDF/A and Swiss QR payment section                      | –                                                                |
| `packages/invoice-xml`  | Invoice exchange format and settlement data                            | –                                                                |
| `packages/mail-layout`  | HTML and plain text rendering for outgoing messages                    | –                                                                |
| `packages/i18n-types`   | Generated translation keys and message types                           | –                                                                |
| `packages/ui`           | shadcn-svelte components + CLinks kit                                  | [packages/ui/AGENTS.md](packages/ui/AGENTS.md)                   |
| `localization`          | `product-catalog.json`: every UI text, de-CH and en-US                 | –                                                                |
| `infra`                 | Compose dev stack, PowerSync config, Postgres init                     | –                                                                |
| `tools`                 | Runs against the whole stack (`media-pilot`: media acceptance)         | –                                                                |
| `docs`                  | Plan, product docs, design systems, prototypes                         | [docs/README.md](docs/README.md)                                 |

`apps/*` may import `packages/*`, never each other. `tools/*` drive the apps from outside and may use their code.

## Non-negotiable rules

- Every UI text and every API error is a key in `localization/product-catalog.json` (de-CH and en-US, Swiss
  spelling without ß). Run `pnpm generate:translations` after changing it.
- Screens never touch storage or `fetch` directly; they go through the repositories in `apps/web/src/lib/data` and
  the platform interfaces in `apps/web/src/lib/platform`.
- Business rules (permissions, validation, numbering, audit) run in the API; clients display and queue.
- Persistent entity IDs are UUIDv7.
- The API touches tenant data only inside `inScope(db, { tenantId, userId }, …)` and connects as `clinks_api`,
  never as the owner. Secrets live in the `auth` schema, which PowerSync never sees.
- Schema changes are new files in `packages/db/migrations`; applied migrations are never edited.
- Pin dependencies to exact versions. Keep pnpm's `minimumReleaseAge` on.
- No secrets in the repo; only `.env` files (git-ignored), with `.env.example` documenting keys.

## Where a change goes

Decide the owner before writing code. If a row names a skill, load it first; it holds the full procedure.

| You are about to…                                       | Owner                                                | Skill                        | Proof before the PR                           |
| ------------------------------------------------------- | ---------------------------------------------------- | ---------------------------- | --------------------------------------------- |
| Add or change a rule used by more than one flow         | `packages/domain/src/<subject>`                      | –                            | Vitest in `packages/domain/test`              |
| Add or change an API request, response or route         | `packages/contracts` → `apps/api`                    | [clinks-api-endpoint][api]   | Integration test including the refusal        |
| Add or change a table, column, policy or grant          | `packages/db/migrations` (new file)                  | [clinks-migration-rls][db]   | `test/rls.test.ts`: another tenant is refused |
| Make a table available offline in web and Flutter       | `packages/sync-schema`                               | [clinks-sync-table][sync]    | Generators with `--check`, write refusal test |
| Change anything a person sees in the web app            | `apps/web`, `packages/ui`                            | [clinks-ui-change][ui]       | Layout guard, e2e path, images for the owner  |
| Touch parties, roles, labels, contact points, addresses | `apps/web/src/lib/data/parties`, `features/contacts` | [clinks-contacts][contacts]  | Unit tests, contact e2e                       |
| Add or change a text or an API error                    | `localization/product-catalog.json`                  | [clinks-i18n][i18n]          | `pnpm check:translations`                     |
| Change a Flutter view, repository or device integration | `apps/mobile`                                        | –, see its guide             | `flutter analyze`, `flutter test`             |
| Pick up an issue, open or finish a PR                   | –                                                    | [clinks-issue-to-pr][pr]     | Green CI                                      |
| Finish any change                                       | –                                                    | [clinks-self-review][review] | Findings fixed or listed in the PR            |

[api]: .agents/skills/clinks-api-endpoint/SKILL.md
[db]: .agents/skills/clinks-migration-rls/SKILL.md
[sync]: .agents/skills/clinks-sync-table/SKILL.md
[ui]: .agents/skills/clinks-ui-change/SKILL.md
[contacts]: .agents/skills/clinks-contacts/SKILL.md
[i18n]: .agents/skills/clinks-i18n/SKILL.md
[pr]: .agents/skills/clinks-issue-to-pr/SKILL.md
[review]: .agents/skills/clinks-self-review/SKILL.md

A change that fits no row: read [docs/architecture.md](docs/architecture.md) › «Wo eine Änderung hingehört», then the
nearest `AGENTS.md`.

## Ask the owner first

Stop and ask Besi before any of these. Everything else you decide yourself and note in the PR.

- Anything on a real system: `ssh debi`, `ssh zep`, files under `/etc/clinks`, production data, DNS, Stripe, mail
  providers. Instead: change the scripts in `infra/production` and let the quality workflow deploy.
- Deleting or rewriting data other than the local dev stack. Instead: write a migration and a test.
- A new runtime dependency or a paid service. Instead: name the need and the candidates in the issue. Upgrades come
  through Renovate and Dependabot; a new environment variable needs no question, only its entry in `.env.example`.
- Changing how sign-in, tokens, crypto, RLS scope or audit work (as opposed to using them). Instead: open an
  `entscheid` issue.
- Editing `.github/workflows`, `component-limits.json` or any other check so that it passes. Instead: fix the code.
- Merging a UI change the owner has not seen. Instead: put the before and after images in the PR and wait.

## Fast checks

`pnpm verify` is the gate, not the feedback loop. While working, run the smallest check that can fail:

```sh
pnpm --filter @clinks/web exec vitest run test/<file>.test.ts
pnpm --filter @clinks/api exec vitest run --project unit test/unit/<file>.test.ts
pnpm --filter @clinks/api exec vitest run --project integration test/integration/<file>.test.ts   # needs dev:services
pnpm --filter @clinks/domain exec vitest run test/<file>.test.ts
pnpm --filter @clinks/<package> check        # types of one package
pnpm exec oxlint <path>                      # lint one file or folder
pnpm exec prettier --check <path>
node scripts/ci/check-components.mjs         # props, state and line limits
node scripts/ci/check-cycles.mjs             # import cycles and module boundaries
node scripts/ci/check-agent-docs.mjs         # this file, the nested guides and the skills
pnpm --filter @clinks/web exec playwright test --grep '@<module>|@smoke'
```

A check that fails twice the same way is information: read the rule it names instead of trying variations.

## Workflow

1. Work starts from a GitHub issue: the open issue in the lowest milestone without open blockers, unless the owner
   says otherwise. One branch and one PR per issue, from `main`; the PR says `Closes #<issue>`. See
   [Issues](docs/ops/issues.md) and the [clinks-issue-to-pr][pr] skill.
2. Implement with tests (unit in `test/`, integration for API/DB, e2e for user paths).
3. Run `pnpm verify` plus the suites your change touches; fix formatting with `pnpm format`.
4. Review your own diff with [clinks-self-review][review] before asking for a merge.
5. Give every new Playwright case its module tag(s). Reserve `@smoke` for critical cross-module journeys. When adding
   a module, update the mapping and tests in `scripts/ci/select-ui-tests.mjs`. See
   [UI test selection](docs/ops/ui-tests.md).
6. Merge only when CI (`verify`, `integration`, `e2e`, `e2e-remote`) is green.
7. Stay inside the issue without stopping for it: a small fix next to your change (a typo, a wrong link, a failing
   assertion you caused to surface) goes in the same PR and is named there. Anything larger becomes a follow-up issue
   that the PR links; keep working on the original one.

The record of finished work is the closed issue and its PR. Do not keep a list of finished items in this file or in
any other guide. Open phase gates stay in [docs/plan.md](docs/plan.md).

Workflow files under `.github/workflows` are maintained by hand (agents in sandboxes may be unable to push them).

## UI prototype

The prototype is the web app in one self-contained HTML file on the in-browser mock (demo sign-in, see
[apps/web/AGENTS.md](apps/web/AGENTS.md)), for showing and reviewing the UI without a backend. Every tool builds it the
same way with `pnpm build:artifact`. Open `apps/web/build-artifact/index.html`, choose a demo account under
«Demo-Zugänge» and sign in. The mock follows the browser's online status, even when all data stays local.
The quality workflow deploys the application separately. This checkout has no GitHub Pages workflow.
Agents do not publish the prototype by hand.
A Claude session may additionally republish it as a claude.ai artifact when the owner asks.

## Skills and guides

Skills live in `.agents/skills`, where Codex and Gemini CLI find them; `.claude/skills` is a link to the same folder
for Claude Code. `.gemini/settings.json` makes Gemini CLI read `AGENTS.md`. If your tool cannot load skills, read the
`SKILL.md` directly. The `clinks-*` skills are written in this repository; who may add one is in
[.agents/skills/AGENTS.md](.agents/skills/AGENTS.md).

`modern-web-guidance` (vendored, locked in `skills-lock.json`) is mandatory for every HTML, CSS and client-side JS
change: search its guides before writing UI code, follow their fallbacks for features that are not Baseline widely
available, and name the applied guides in the PR. Where a guide and a rule in this repository disagree, the guide
wins; say so in the PR. Skip it for backend, infra, tooling and test-only work. Update with
`pnpx modern-web-guidance@latest update`.

Keep these files true: when a command, path or rule changes, change the guide in the same PR.
`node scripts/ci/check-agent-docs.mjs` (part of `pnpm verify`) fails on a dead link, a command that no longer exists,
a guide nothing links to, or a file over its size budget. Add a rule here only after an agent got it wrong and no
check could have caught it; prefer a check.
