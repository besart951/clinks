# apps/web — SvelteKit SPA

Static single-page app (adapter-static, hash router). No SSR and no server routes: all server logic is in `apps/api`.
The app `tsconfig` must extend `$app/tsconfig`. The same rules apply to `packages/ui`.

## Data and backend modes

- The workspace talks to one `Backend` (`src/lib/backend/types.ts`), chosen when the app is built:
  `backend/remote.ts` with `VITE_API_URL`, `demo/backend.ts` without. `composition/workspace.ts` loads it with `import()`,
  so the API build can keep the mock server out of the initial bundle. Everything demo-only lives in `src/lib/demo/` (seed, the server's
  rules for the demo tables in `DemoWorkspaceTables`, the `Mock…` stand-ins, `MockAuthGateway`); the build fails
  when code outside that folder imports it statically (`demoStaysLazy` in `vite.config.ts`). A demo-only flag or
  value reaches screens as `workspace.demo` (null with the API), never by importing from `demo/`.
- What only one backend can do is a capability on its interface, `null` where it is missing: `AccountOperations`
  has `billing` (`hosted` or `in_app`), `deleteAccount` and `platform`. Screens ask for the capability and say what
  applies. Keep backend selection in `composition/`.
- A service with both backends is an interface in `src/lib/data` with its remote implementation next to it
  (`RemoteMailSettings`, `remoteMediaOffers`, `syncedWorkspaceTables`); the demo's twin implements the same shape.
  No `client ? remote : demo` branches inside a service.
- Without `VITE_API_URL` everything runs in the browser. Demo sign-in `besi@stille.ch` / `demo1234`, codes `000000`
  (verify/reset) and `123456` (2FA). The single-file build and `pnpm test:e2e` use this mode.
- With `VITE_API_URL` sign-in goes through `session/remote-auth.ts` (behind `AuthGateway`), and synced tables go
  through `src/lib/sync` (`@powersync/web`). Writes land in local SQLite first and go up via `POST /sync/write`.
  The starter data a new tenant can choose is loaded on demand (`composition/starter-rows.ts`).
- Screens and view models depend only on repository methods (`list`, `get`, `create`, `update`, `remove`,
  `restore`, `subscribe`) and platform interfaces (`src/lib/platform`: `FileStore`, `SecureStorage`, `Notifier`,
  `Updater`). Never call `fetch`, `localStorage` or IndexedDB from a screen.
- Errors arrive localized from the API or mock; render them verbatim, no local error maps.
- Unhandled errors go to the error log by themselves (`WorkspaceRoot`, `workspace.errorLog`): no page reports its
  own, and a failure the app shows to the person is an `ApiError`, which is never reported. A report carries the
  error's name, message and stack, the route with ids replaced and the build; nothing of the person or their input.
- A page that shows a file with health data (patient, Spitex client) tells the access log when it opens:
  `workspace.recordAccess.opened(partyId, 'patient' | 'client')` in `onMount`, behind the same module and right as
  the page. It never waits or fails; offline openings are kept on the device and sent later.

## Svelte 5

- Runes only. `$derived` / `$derived.by()` for computed values; event handlers for actions and mutations.
  `$effect` only for DOM measurement, non-reactive third-party integrations and cleanup — never to sync state.
- Feature logic lives in view-model classes in `src/lib/features` with rune fields (`busy = $state(false)`), created
  in the component or provided via `setContext`/`getContext`.
- One responsibility per component; split when a component holds more than 5–8 pieces of state.
- At most 3–4 props or parameters; group related values into one typed object (pass `user: UserProfile`, not
  `name`, `email`, `role`, …).
- `pnpm verify` holds these rules (`scripts/ci/check-components.mjs`): at most 4 props (`children` and `...rest`
  aside), 8 `$state` fields and 400 lines per component. Use a destructured `$props()` declaration. The check reads the
  module and instance scripts with the Svelte and TypeScript parsers. The exception list
  (`scripts/ci/component-limits.json`) is empty. Keep it empty by moving workflows into tested feature models
  and grouping only values that belong together.
- Prefer `function name() {}` and method syntax; arrow functions for short inline callbacks.

## UI

For new or redesigned detail pages, follow the owner's [compact detail page pattern](../../docs/design-system/clinks/README.md#compact-detail-pages). Use the contact page as the reference. Keep unrelated screens unchanged unless requested.

Follow the [web standards](../../docs/design-system/web-standard.md) and [review examples](../../docs/design-system/web-abnahme.md).
For a new page, dialog or sheet, include the entry in the [web inventory](../../docs/design-system/web-inventar.md).
Check the populated interaction on desktop and mobile after each correction. Inspect the actual picture, including
icons, field actions, focus, long values, overlays and errors. Use synthetic data and keep access links out of screenshots.

- Use the shadcn-svelte components in `packages/ui/src/lib/components/ui` first; add a missing one there with the
  shadcn-svelte CLI instead of hand-rolling it. App-specific building blocks go in `packages/ui/src/lib/kit`.
- Tailwind utilities, tokens from the design system ([docs/design-system](../../docs/design-system)); accessible
  labels, focus states and live regions; keyboard-operable controls.
- In-app forms use `FormField`, `Input`, `Textarea`, `Choice`, `Switch` and `Checkbox`, never native `<select>` or
  checkboxes. One choice out of a few that each need an explanation is an `OptionCards` group (real radios in a
  fieldset); a file is picked with `FileButton`. Only the public guest pages (booking widget, signing, catalog) keep native controls and their own CSS
  (`guest.css`, `guest-form.css`, `guest-sign.css`), because the booking widget is built on its own. Call the
  workspace `workspace`.
- Every visible text is a catalog key (`ui.ws.*`, `error.ws.*`). Dates and CHF in de-CH format.
- Lists whose order the user sets (playlist entries, steps, priorities, sequences) are reordered by dragging a
  grip: use `SortableList` (`components/common`), never up/down arrow buttons. It brings the keyboard path (Space
  picks up, arrows move, Space drops, Escape restores) and the announcements; secondary row actions such as remove
  sit in the row with `reveal`.
- Optional fields and dependent options appear only when they apply (progressive disclosure): empty optional values
  as dashed chips (`PropertyChips`), switches with their help behind the «i» and their sub-options indented under them while on (`SwitchRow`),
  seldom-changed choices as a pill (`PillSelect`).
- Run the `modern-web-guidance` skill before writing HTML/CSS/client JS (see root `AGENTS.md`).

- Fixed sets from `@clinks/domain` get their UI mappings as `satisfies Record<TheType, …>` next to the feature
  (`contactRoleLabels`, `labelColorClasses`, `linkKindLabels`, `clientStatusTone`), so a new value does not compile
  until it has its text, colour and tone. Values from a select or URL are checked with the domain's `isTheType`.
- Badges mark deviations only (design system, Badge): an active client, a normal state or a fact gets no badge;
  facts such as «Mehrere Werte» are caption text. `ClientStatusBadge` renders nothing for `active`.
- One primary action per view (blue button); further actions go in the ⋯ menu. Help and explanations sit behind a
  toggletip («i» button), not as permanent text under every field. Information shown on hover also opens on tap or
  focus; hover may never be the only way to reach a control or a value.
- Read-only values are text, not disabled inputs; a field the role may not change shows no edit affordance.
- Toasts appear bottom right. A bar that sticks to the bottom with save or publish buttons gets
  `{@attach actionBar}` (`@clinks/ui/kit/action-bar`), so the toasts rise above it instead of covering its buttons.
- One saving model: single values save on their own (in-place fields on Enter or blur, switches and choices on
  change, with a confirmation); only a group of values that belong together (password, reminder level, point value)
  has a button. See [responsive-review](../../docs/design-system/responsive-review.md).
- Validation shows after interaction: put the control in a `FormField` with the native constraint (`required`,
  `type="email"`, `pattern`, `min`); `FormField` reveals the browser's check only on `:user-invalid`, keeps
  `aria-invalid` in step and announces the error once. A field with a fixed format names it in `format` (above the
  control). Formatted values use the inputs in `components/common` (`AhvInput`, `PhoneInput`, `MoneyInput`, …).
- One calm, dense picture ([design system › Shell and page head](../../docs/design-system/clinks/README.md)): the
  sidebar on `sunken` with the current page as a raised pill; `PageHeader` is one line (title 18px, description and
  help behind the «i», `context` beside the title, actions right); one setting out of a few is `Segments`; coloured
  chips are tinted with a dot; counts and badges are tinted.
- Views of the same data are tabs on the page (`CalendarViewTabs`, selection by activation when the view changes the
  address); other content is a section link or a navigation entry. Filters are visible chips, not a hidden mode.
  The calendar's view, period and filters live in the address (`features/calendar/calendar-views.ts`).
- Lists and calendar blocks name the person before the service or the code. Empty optional sections stay collapsed
  behind «Feld hinzufügen».
- Prefer the shared building blocks (`SettingsCard`, `FormField`, `OptionCards`, `Choice`, the kit components) to
  a custom layout. A grid that holds a wide table or board uses shrinkable tracks (`grid-cols-1`,
  `minmax(0,1fr)`), so the wide part scrolls in its own region instead of widening the page; component rows adapt
  with container queries (`@container`, `@lg:`).
- Layout guard: `test/e2e/layout-guard.spec.ts` opens every page and the main dialogs at 390 px and 1440 px and
  fails when the page scrolls sideways or something is cut off (`layout-probe.ts`). A new page, route or main
  dialog gets a step there, with its module's area. Checklist for reviewers: `docs/design-system/responsive-review.md`.

## Contacts: parties, roles, labels, relationships

Model and reasons: [docs/product/party-modell.md](../../docs/product/party-modell.md) and
[docs/product/kontakt-merkmale.md](../../docs/product/kontakt-merkmale.md).

- A contact is a **party** (`parties`) composed with its profile, contact points, addresses, work relationships, roles
  and role facets. Never `extends`: compose types and records, and pass the narrow projection a module needs.
- Screens read parties as `PartyView` (see `loadPartyViews` and `loadPartyView` in `data/parties/directory.ts`). Modules outside the
  contacts only use `id`, `name` and a `Contactable`: `view.contactable` in general, `view.billing` for invoices,
  `view.care` for visits. Do not read e-mail, phone or address from the raw tables in a screen.
- Writes go through `data/parties/edit.ts` and `data/parties/remove.ts`. For a single row use
  `savePartyField` (`features/contacts/contact-writes.ts`) or `savePatientField` for a role's facet. A profile is
  created under the party's id (`create(draft, party.id)`); the server derives the display name from the profile.
- A contact is sorted three ways, never by free text: fixed **roles** (`party_roles`, `features/contacts/contact-roles.ts`),
  **labels** from the workspace's catalog (`parties.labels`, Settings › Merkmale) and **relationships**
  (`party_links`). Do not add text tags, text fields that categorise (insurer, status, employer) or local tag lists.
- What the code acts on is a fixed value, not a label: the Spitex client status lives on the client role
  (`client-status.ts`), because a catalog option can be renamed. Labels are for sorting and filtering only.
- Show a role, a label group, a link or a facet only through `canSeeRole` / `canSetRole` (module booked and right
  held), never by checking a permission string; role-bound groups and links follow their role (`groupsFor`,
  `partyLinkRoleFor`).
- Reuse the building blocks: `ContactPicker` (choose a party), `LabelChip` (one label), `ContactLabelFields` (pick
  labels for a contact; `rows` on detail pages), `LabelChecklist` / `LabelFilter` (choose or filter by labels, any
  within a group and every group), `ContactLinks` with `ContactLinksModel` (relationships), `ContactEmployments`
  (work relationships), `ContactPoints` with `ContactPointsModel` and `ContactAddresses` with
  `ContactAddressesModel` (every contact point and address of a party, per context, with the main entry),
  `ClientStatusBadge`.
- A list of entries that are edited one at a time in their row is built from `EntryEditor` (the one open form),
  `ContactEntryForm` (focus, Escape, errors at the field) and `ContactEntryActions` (the row's menu); entries with one
  main one per scope use `data/parties/primary-entry.ts` (`takesMain`) and `features/contacts/main-entry.ts`
  (`makeMainEntry`). `data/parties/entry-changes.ts` plans changes for both the full form and inline editors. The contact page lists contact points and
  addresses in their sections, so its master data only holds `identityFields`; the files of patients and clients keep
  `contactFields` with the entry their purpose picks.
- Every entry row on the contact page is a `ContactEntryRow` (value, caption, `ContactEntryActions` menu). Empty
  sections and side cards are hidden; `ContactSections` opens one from the master data's «Feld hinzufügen»
  (`AttributeList` `more`) with its add form (`reveal`), and hides it again when that form is cancelled.
- Arrays from a `$state` draft go to a repository as `$state.snapshot(…)`: the demo store clones what it keeps.

For UI changes, follow the [desktop and mobile review](../../docs/design-system/responsive-review.md) and verify the opened interaction with populated data.

## Tests

- Tests live in `test/`, never next to code in `src/`. Unit: Vitest (`pnpm --filter @clinks/web test`).
- E2E: `test/e2e`, Playwright with the installed Chrome. `pnpm test:e2e` runs on the mock; `test:e2e:remote` runs
  against the production build + preview with the real API (offline navigation needs the built app).
- Add or update an e2e path when you change a user flow.
