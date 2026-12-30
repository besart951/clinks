---
name: clinks-self-review
description: Review of a finished CLinks diff against the project's architecture, security and code rules before asking for a merge. Use after implementing a change and before opening or updating a PR, or when asked to review a branch or PR in this repository.
---

# Self-review

Review as someone who did not write the code. If your tool can start a fresh sub-agent, give it this file and the
diff and nothing else; otherwise reread the diff from the top after a break from the implementation.

```sh
git diff --stat origin/main...HEAD
git diff origin/main...HEAD
```

Report findings in three groups: **must fix** (wrong behaviour, a rule below broken), **should fix** (smell with a
concrete cost), **note** (taste). Fix the first group, fix or justify the second, drop the third unless it is free.
Do not gold-plate: no refactoring of code the issue did not touch.

## Does it do what the issue asked

- Every acceptance criterion is met and you can say how you checked it.
- Nothing outside the issue changed. Drive-by edits go in a follow-up issue.

## Is each line where it belongs

- A rule that is true without database, clock or request is in `packages/domain`, with a test.
- Rights, validation, numbering and audit are decided in the API. A client may show the same error early; it never
  decides.
- A screen calls a repository or a platform interface. No `fetch`, `localStorage`, `sessionStorage` or IndexedDB.
- No `client ? remote : demo` branch; nothing outside `apps/web/src/lib/demo` imports from it statically.
- An app imports packages, never another app. Packages are used through their public exports.

## Tenant and data safety

- Every query on tenant data runs inside `inScope(db, { tenantId, userId }, …)`.
- A new table has RLS enabled and forced, and a test in which another tenant is refused.
- A new auth or permission rule has a test for the refusal, not only for the success.
- No secret, token, real name or health detail in code, fixtures, logs, screenshots or the PR text.
- Health data that a page opens is reported through `workspace.recordAccess.opened(…)`.

## TypeScript

- Records and domain types are composed, not built with `extends` (see the party model). Pass the narrow
  projection a module needs.
- Fixed sets are `as const` arrays with a derived union, never `enum`. Mappings are `satisfies Record<TheType, …>`;
  a `switch` ends in `default: return unreachable(value)`.
- No `as unknown as`, no `any`, no `@ts-ignore`. Text from outside goes through an `isTheType` guard.
- Money is integer Rappen. Ids are UUIDv7 and typed, not bare `string`, where a domain type exists.
- Time and randomness come in as parameters where a test needs to fix them.

## Svelte

- Runes only. No `$effect` that copies state into state.
- Limits: 4 props, 8 `$state` fields, 400 lines; the exception list stays empty.
- Arrays from a `$state` draft reach a repository as `$state.snapshot(…)`.

## Smells worth a finding

Dead code and unused exports. A function that does two things joined by «and». The same branch written twice. A
boolean parameter that selects between two behaviours. A comment that restates the code or tells the history of the
change. A test that asserts on mocks instead of behaviour, or that would still pass with the fix removed.

## Texts and generated files

- No user-visible string literal outside `localization/product-catalog.json`.
- Generated files changed only through their generator: `openapi.json`, `powersync-schema.generated.ts`,
  `schema.g.dart`, `strings.g.dart`, the translation key types.
- No applied migration edited.

## Guides

If the change made a command, a path or a rule in an `AGENTS.md` or a `SKILL.md` untrue, the same PR corrects it.

## Done when

`pnpm verify` passes, no **must fix** is open, and the PR lists what you decided not to fix and why.
