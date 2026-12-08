# PLZ-Verzeichnis für Ortsvorschläge

Adressfelder schlagen zur Postleitzahl den Ort vor (Entscheid [#348](https://github.com/besart951/clinks/issues/348)).
Hat eine PLZ mehrere Orte, stehen sie zur Wahl. Das gilt für die Adressformulare (`AddressFields`) und für die
Adressgruppe der Inline-Felder auf Kontakt-, Patienten- und Firmenseiten.

## Quelle und Lizenz

- **Daten:** Amtliches Ortschaftenverzeichnis mit Postleitzahl und Perimeter, Bundesamt für Landestopografie
  swisstopo. Es umfasst die Schweiz und Liechtenstein. Datensatz `ch.swisstopo-vd.ortschaftenverzeichnis_plz`,
  CSV in LV95:
  <https://data.geo.admin.ch/ch.swisstopo-vd.ortschaftenverzeichnis_plz/ortschaftenverzeichnis_plz/ortschaftenverzeichnis_plz_2056.csv.zip>
- **Lizenz:** Freie Geodaten (OGD) von swisstopo. Die Nutzung ist frei, auch kommerziell. Wer die Daten
  veröffentlicht oder an Dritte weitergibt, muss die Quelle angeben
  ([Nutzungsbedingungen](https://www.swisstopo.admin.ch/ogd-conditions)).
  Die erzeugte Datei trägt die Quellenangabe im Feld `source`. Der ⓘ-Toggletip der Ortsauswahl zeigt sie an.
- **Stand im Repo:** 1.12.2026. swisstopo veröffentlicht am Ersten jedes Monats eine neue Fassung.

## Grenzen

Das Verzeichnis enthält nur Postleitzahlen von Gebäudeadressen. Postfach-, Firmen- und Verwaltungs-PLZ fehlen,
zum Beispiel 3001, 3003 und 8000. Eine unbekannte PLZ wird deshalb nach dem Verlassen des Feldes nur als Hinweis
gemeldet («Zu PLZ … ist kein Ort verzeichnet. Bitte prüfen.»). Speichern bleibt möglich. Das Format prüft weiterhin
`validPostcode`.

## Technik

- `apps/web/src/lib/features/address/swiss-places.json`: PLZ → Orte, etwa 80 kB, von Prettier ausgenommen.
- `apps/web/src/lib/features/address/places.svelte.ts` (`swissPlaces`) lädt die Datei mit `import()`, sobald ein
  Adressfeld zum ersten Mal bearbeitet wird. Sie liegt nicht im Start-Bundle. Der Service-Worker legt sie für den
  Offline-Betrieb ab.

## Aktualisieren

1. Die ZIP-Datei von der oben genannten Adresse herunterladen und in einem leeren Ordner entpacken.
2. Die JSON-Datei neu erzeugen und dabei den Stand angeben:

   ```sh
   node scripts/data/swiss-places.mjs /pfad/AMTOVZ_CSV_LV95/AMTOVZ_CSV_LV95.csv 1.1.2027
   ```

3. Den neuen Stand oben eintragen. Danach `pnpm verify` und die Adress-Tests ausführen:
   `PLAYWRIGHT_PORT=5199 pnpm --filter @clinks/web exec playwright test --grep "postal code"`.

Ein jährliches Update genügt. Neue Ortschaften sind selten. Eine fehlende PLZ blockiert nichts.
