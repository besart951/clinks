---
name: clinks-i18n
description: Procedure for adding, changing or removing a text in CLinks, for the web app, Flutter, mail and API errors. Use whenever a label, message, error, audit text or mail text is introduced or reworded, or when a hard-coded string appears in a diff.
---

# Texts and API errors

Every text a person reads is a key in `localization/product-catalog.json`. There is no second place.

## Steps

1. Add the key under `translations.shared`. Keys match `^(audit|error|mail|ui)\.[a-z_]+(\.[a-z_]+)*$`: lower case,
   underscores, dots between parts. Web workspace texts start with `ui.ws.`, their errors with `error.ws.`.
2. Give both `de-CH` and `en-US`. German is Swiss: «ss» instead of «ß», guillemets «…», `CHF 1'234.50`, dates as
   `31.12.2026`. Write what the person can do next, not what the system did.
3. Reuse before adding: search the catalog for the German text first. One meaning, one key.
4. Generate, then use the key:

   ```sh
   pnpm generate:translations
   ```

   This writes the TypeScript keys in `packages/i18n-types` and `apps/mobile/lib/l10n/strings.g.dart`. Never edit
   either by hand.
5. In the API a failure is `new ApiError(status, 'error.…', fields?)`; the error handler localizes it. Clients render
   it verbatim: no local error maps, no hand-written fallback text.
6. Removing a text: remove the key and generate; the type check then shows every remaining use.

## Done when

```sh
pnpm check:translations
pnpm --filter @clinks/web exec vitest run test/catalog-keys.test.ts
```

Both pass and the diff contains no user-visible string literal outside the catalog.
