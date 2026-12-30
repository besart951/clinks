---
name: clinks-ui-change
description: Procedure for any change a person can see in the CLinks web app or UI kit, from modern-web-guidance through shared components to the layout guard and the before and after images for the owner. Use before writing or editing Svelte markup, CSS, Tailwind classes or client-side interaction in apps/web or packages/ui.
---

# UI change

Rules live in [apps/web/AGENTS.md](../../../apps/web/AGENTS.md) and [packages/ui/AGENTS.md](../../../packages/ui/AGENTS.md).
This skill is the order of work. For parties and contacts also load [clinks-contacts](../clinks-contacts/SKILL.md).

## 1. Before writing markup

1. Search [modern-web-guidance](../modern-web-guidance/SKILL.md) once per capability (dialog, table, form validation,
   drag and drop, …) and retrieve the matching guide. Note the guide ids for the PR. Where a guide and a rule in this
   repository disagree, the guide wins; name the conflict in the PR.
2. Look for an existing building block, in this order: `packages/ui/src/lib/components/ui` (shadcn-svelte),
   `packages/ui/src/lib/kit`, `apps/web/src/lib/components/common`, then the feature's own folder. Build a new one
   only when none fits, and build it reusable: shadcn-svelte CLI for a primitive, `packages/ui/src/lib/kit` for a
   CLinks block.
3. For a detail page, open the contact page as the reference
   ([compact detail pages](../../../docs/design-system/clinks/README.md#compact-detail-pages)).

## 2. While building

- Logic goes in a view-model class in `apps/web/src/lib/features`; the component renders it. Limits: 4 props,
  8 `$state` fields, 400 lines. `$effect` only for DOM measurement, third-party integrations and cleanup.
- Minimal first, details on demand: optional fields behind «Feld hinzufügen», help behind the «i», dependent options
  under their switch.
- A list whose order the user sets uses `SortableList` with its grip. Never arrow buttons, never the whole card as
  the handle.
- One primary action per view. Single values save on their own; only a group that belongs together gets a button.
- Every visible text is a catalog key: [clinks-i18n](../clinks-i18n/SKILL.md).
- Hover is never the only way to a control or a value.

## 3. Prove it

1. A new page, route or main dialog gets a step in `apps/web/test/e2e/layout-guard.spec.ts` with its module's area,
   and an entry in the [web inventory](../../../docs/design-system/web-inventar.md).
2. A changed user flow gets or updates an e2e case with its module tag.
3. Run:

   ```sh
   node scripts/ci/check-components.mjs
   pnpm --filter @clinks/web check
   pnpm --filter @clinks/web exec playwright test --grep '@<module>|@layout'
   ```

4. Look at it yourself, on the demo (`pnpm dev`, a demo account), with populated data and long values, at
   1440 × 900 and 390 × 844, in light and dark. Open the interaction you changed: the dialog, the menu, the error
   state, the keyboard path. Follow the [manual review](../../../docs/design-system/responsive-review.md#manual-review).
   Correct what you find and look again.

## 4. Hand over

Put before and after images of the opened interaction, desktop and phone, in the PR. Synthetic data only, no access
links in a screenshot. Then stop: a UI change is merged after the owner has seen the images.

The PR section «Modern Web Guidance» lists the guides applied, or says why none matched.
