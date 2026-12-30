# packages/domain — pure rules

- Pure TypeScript: no imports from other packages, no I/O, no framework code. Time and randomness come in as
  parameters (a default like `now = Date.now()` is fine) so tests stay deterministic.
- Holds money and VAT, Swiss QR bill, scheduling, permissions, plans, IDs (UUIDv7) and shared types.
- Types live with their subject, not in one collection file: `records` (ids, revision, tenant), `modules` (modules,
  plans, industries, permissions), `tenancy`, `contacts`, `appointments`, `documents`, `invoices`, `tasks`, `mail`,
  `physio`, `care`, `activity`, and next to their rules where they have them (`address`, `contact-labels`). Import
  from the subject (`@clinks/domain/appointments`). Modules never import each other in a circle, type imports
  included; `pnpm verify` checks it (`scripts/ci/check-cycles.mjs`).
- Keep pure rules together in a subject directory under `src`. Expose each public module explicitly in
  `package.json`, preserving its import path for callers. Private modules can stay inside the directory.
  The import graph between subjects must also be acyclic. Values in `shared` may only depend on `shared`.
  Cross-subject features import the smallest module that owns the values they need.
- Money is integer Rappen, never floats. Prefer branded/domain types over raw `string` IDs.
- Every rule has a Vitest test in `test/`.
- Fixed sets (roles, statuses, kinds) are `as const` string arrays with a derived union type, never TypeScript
  `enum` (the API runs on Node's type stripping). Every per-value mapping is
  `satisfies Record<TheType, …>` and every `switch` over one ends in `default: return unreachable(value)`, so adding
  a value fails to compile wherever it is not handled yet. Values travel as plain strings (DB, URLs, JSON, sync);
  text from outside is checked with an `isTheType` guard, not cast. A DB `CHECK` on such a column gets an
  integration test that compares it with the array.
