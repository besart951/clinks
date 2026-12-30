# Produktübersetzungen

`product-catalog.json` ist die einzige gepflegte Quelle für alle produktbesessenen Übersetzungen. `de-CH` ist zwingend und die Standardsprache. Deutsche Texte folgen der Schweizer Rechtschreibung: `ss` statt `ß`, Umlaute bleiben erhalten.

Für jeden Schlüssel gehören `de-CH` und `en-US` in den Katalog. Weitere Sprachen sind optional. Fehlt eine Übersetzung, liefert der Server den deutschen Standardtext.

`pnpm generate:translations` aktualisiert die TypeScript-Schlüssel in `packages/i18n-types/src/product-translation-key.generated.ts` und die mobilen Texte in `apps/mobile/lib/l10n/strings.g.dart`. Der mobile Generator nutzt dafür dieselbe Funktion in `apps/mobile/tool/strings.mjs`. Die generierten Dateien nicht von Hand bearbeiten.

Die Datenbank enthält keine Produkt-Basiswerte. Super-Administratoren speichern dort ausschliesslich Translation Overrides; diese überlagern den Katalog zur Laufzeit.
