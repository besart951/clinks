# CLinks Workspace

Agent rules for this app: [AGENTS.md](AGENTS.md).

The complete SaaS front end for CLinks. Without `VITE_API_URL` it runs **without a backend**. It covers the platform shell, account
and tenant management, and all modules — contacts, calendar, tasks, mail, documents, finance, physio and home care
(Spitex) — through tenant-scoped repositories. Set `VITE_API_URL` to use the API and PowerSync, or leave it unset for the standalone demo.

## Synced workspace

The eight modules use the signed-in tenant’s SQLite repositories. PowerSync delivers rows for the active membership and role. Notifications are private to their recipient. The activity feed and staff directory are read-only projections. Existing local-only rows migrate in a validated transaction. Failed imports retain their source data. Accounts, roles and company settings use the API. The standalone demo keeps its own storage.

Offline edits survive a restart of the installed or previously loaded production build. Reconnecting sends its queued transactions. Invoice numbers appear after server acknowledgement. Clinical notes are append-only. The service worker caches the app shell and static assets. Signing out clears local synced records and account data.

With S3 configured, the first upload (up to 1 MB) travels in the durable write queue. After acknowledgement the database carries the immutable object reference. Viewing the original on another device, replacing a version and restoring a previous one use the file API. The standalone demo keeps file bytes in browser storage. Configure the API’s AWS credentials, bucket and endpoint, and run its bucket initialiser with the retention settings described in the [production runbook](../../infra/production/README.md).

For shared planning notes set VITE_COLLAB_URL (locally ws://localhost:1234), then start `pnpm --filter @clinks/collab start` with DATABASE_URL, TOKEN_ISSUER and JWKS_URL. Online participants see presence and shared edits. Stored Yjs state is tenant-scoped. Run the real-browser tests with TEST_VERSIONED_FILES=1, VITE_COLLAB_URL and VITE_API_URL to include both services.

```sh
pnpm --filter @clinks/web dev       # http://localhost:5176
pnpm --filter @clinks/web test      # unit tests (Vitest)
pnpm --filter @clinks/web test:e2e  # Playwright, uses the local Chrome
pnpm --filter @clinks/web build:artifact  # one self-contained HTML file in build-artifact/
```

## Demo accounts

All accounts use the password `demo1234`.

| Account                  | What it shows                                                       |
| ------------------------ | ------------------------------------------------------------------- |
| `besi@stille.ch`         | Administrator of _Stille Physio_ and _Stille Spitex Seeland_        |
| `sandra.roth@stille.ch`  | Therapist with the protected User role                              |
| `jonas.keller@stille.ch` | Custom _Accounting_ role: finance only, other areas are hidden      |
| `admin@clinks.ch`        | Platform super administrator: tenants, feature flags, support login |

Codes in the prototype: email verification and password reset `000000`, two-factor `123456`.

## How the mock backend works

The app assembles a workspace in `src/lib/workspace.svelte.ts`. The factory in `src/lib/composition/workspace.ts`
loads the remote or demo backend. A feature declares only the methods and state it uses from `Workspace`.

- `src/lib/demo/database.ts` passes latency, failure and connectivity settings to `WorkspaceCache` in
  `src/lib/data/database.ts`. A failed save restores the data from before the change.
- `src/lib/demo/repository.ts` scopes operations to the active tenant, checks permissions and revisions and records
  changes. The rules in `src/lib/demo/<area>/` use the same contracts and domain functions as the API.
- `src/lib/demo/account/operations.ts` assembles the account, team, role and billing operations.
  The corresponding remote implementations live in `src/lib/data/account/`.
- `src/lib/demo/seed.ts` assembles deterministic examples relative to today. The developer menu can reset this data
  or simulate slow, failed and offline requests.

The contract tests in `test/repository-contract.test.ts` run against both demo storage and a SQLite test adapter.
They check tenant isolation, revision conflicts, deletion and restoration.

## Structure

```
../../packages/domain/src/     pure rules and types by subject
../../packages/contracts/src/  schemas, repository capabilities and wire formats
src/lib/composition/           backend selection and lazy feature factories
src/lib/data/                  repository interfaces, HTTP adapters and projections
src/lib/demo/                  in-browser services and example data
src/lib/sync/                  PowerSync, local transactions and role-specific reads
src/lib/session/               sign-in, active tenant and session lifetime
src/lib/platform/              browser and device capabilities
src/lib/i18n/                  German and English catalog lookup
src/lib/state/                 resources, actions, shortcuts and theme
src/lib/features/              view models and presentation rules per feature
src/lib/components/            shared controls, shell and feature components
src/routes/                    pages under the signed-in shell and public entry points
test/                          unit tests and Playwright scenarios
```

All texts are keys in `localization/product-catalog.json` (`ui.ws.*`, `error.ws.*`); run `pnpm generate:translations`
after changing it. The app uses hash routing so the static build works anywhere, including as a single HTML file.

## Standalone demo limitations

No data leaves the browser: mail is not sent, payments are not charged, files stay in `localStorage` (1 MB per
file). The demo network simulator can reject requests. The connected build exercises the durable offline queue.
