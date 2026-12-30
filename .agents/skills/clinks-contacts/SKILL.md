---
name: clinks-contacts
description: Rules and building blocks for parties in the CLinks web app. Use before reading or changing contacts, patients, Spitex clients, roles, labels, relationships, contact points, addresses or employments in apps/web, or when another module needs a person's name, e-mail, phone or address.
---

# Contacts: parties, roles, labels, relationships

Paths are relative to `apps/web/src/lib` unless they start with `docs/`.

Model and reasons: [docs/product/party-modell.md](../../../docs/product/party-modell.md) and
[docs/product/kontakt-merkmale.md](../../../docs/product/kontakt-merkmale.md).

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

## Done when

- No screen reads e-mail, phone or address from a raw table; it uses `PartyView` or a `Contactable`.
- No new free-text field or local list sorts contacts.
- `pnpm --filter @clinks/web exec vitest run test/contact-form.test.ts test/contact-entries.test.ts test/contact-labels.test.ts test/contact-sections.test.ts` passes, and the contact e2e cases (`--grep '@contacts|@smoke'`) when a flow changed.
