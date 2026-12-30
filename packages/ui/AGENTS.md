# packages/ui — components and kit

The rules of [apps/web/AGENTS.md](../../apps/web/AGENTS.md) (Svelte 5, UI) apply here too. Before any change load
the [clinks-ui-change](../../.agents/skills/clinks-ui-change/SKILL.md) skill.

| Folder                          | What                                                                 | How it changes                                               |
| ------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| `src/lib/components/ui`         | shadcn-svelte primitives (style and aliases in `components.json`)    | Add with the shadcn-svelte CLI. Do not hand-write one.       |
| `src/lib/kit`                   | CLinks building blocks (`SettingsCard`, `Toggletip`, `Accordion`, …) | By hand, reusable, under the component limits                |
| `src/styles.css`, `src/kit.css` | Tokens and shared styles                                             | Values follow [docs/design-system](../../docs/design-system) |

- Nothing here knows the product: no repository, no workspace, no catalog key, no import from `apps/*` or from a
  business package. Texts and data come in as props or snippets.
- A block used by one feature only stays in `apps/web/src/lib/components/<feature>`. It moves here when a second
  feature needs it.
- A new file under `src/lib/kit` that is not a `.svelte` component needs its own entry in `exports` of
  `package.json` (see `action-bar`, `avatar`, `inline-edit`).
- `scripts/ci/check-components.mjs` checks the kit: at most 4 props, 8 `$state` fields, 400 lines. The exception list
  stays empty.
- Accessible by construction: a visible label or `aria-label`, a focus state, keyboard operation, and nothing that
  only appears on hover.

## Checks

```sh
node scripts/ci/check-components.mjs
pnpm --filter @clinks/web check          # svelte-check, covers the kit through the web app
pnpm --filter @clinks/web exec playwright test --grep '@layout'
```
