# Browserprüfungen für CLinks

| Auslöser               | Browserprüfungen                                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull Request           | Smoke-Tests plus die von den geänderten Dateien betroffenen Module, mit Demo-Daten und mit API. Bei Änderungen an gemeinsamem Laufzeitcode oder unklarer Zuordnung läuft die ganze Suite. |
| Push auf main          | Der Release wartet auf die Smoke-Tests mit echter API sowie auf Verify und die Datenbankintegration.                                                                                      |
| Nachtlauf um 01:17 UTC | Die vollständige Demo- und API-Suite läuft für einen neuen Stand von main. Ein fehlgeschlagener vollständiger Lauf kann in der nächsten Nacht erneut geprüft werden.                      |
| Manuell                | Unter **Actions → Quality → Run workflow** die gewünschte Branch wählen. Dieser Lauf prüft die gesamte UI und löst kein Deployment aus.                                                   |

## Auswahl lokal nachvollziehen

Nach dem Aktualisieren von `origin/main` im Feature-Branch ausführen:

```sh
filter=$(node scripts/ci/select-ui-tests.mjs "$(git rev-parse origin/main)" "$(git rev-parse HEAD)")
pnpm --filter @clinks/web exec playwright test --grep "$filter" --list
```

Ohne `--list` startet der Browserlauf. Für einen einzelnen Bereich genügt beispielsweise `--grep '@planner|@smoke'`. Bei einer geänderten Playwright-Datei laufen immer alle Fälle dieser Datei. [Die Modulzuordnung](../../scripts/ci/ui-test-modules.mjs) legt fest, welche weiteren Bereiche betroffen sind. So prüft eine Änderung an den öffentlichen Empfängeranfragen die Anmeldung, Dokumente, Finanzen und E-Mail. [Die Auswahl](../../scripts/ci/select-ui-tests.mjs) kombiniert die Tags und Dateinamen und wählt bei unbekannten Abhängigkeiten den vollständigen Lauf. Tests für mehrere Fachbereiche tragen mehrere Tags. Ein neuer Playwright-Test erhält mindestens ein Modul-Tag. Die wenigen Smoke-Tests decken die wichtigsten Wege durch die Anwendung ab. Zusätzliche fachliche Varianten gehören bevorzugt in die Domain- oder API-Suite.

Die Einstiegspunkte `workspace.spec.ts`, `office-layout.spec.ts`, `mobile.spec.ts` und `remote.spec.ts` registrieren Testgruppen aus dem jeweils gleichnamigen Verzeichnis. Eine Änderung an `workspace/invoices.ts` wählt daher `workspace.spec.ts` mit allen zugehörigen Szenarien aus. Gemeinsame Vorbedingungen wie die Prüfung der Skriptrichtlinie bleiben am Einstiegspunkt.

Änderungen am Übersetzungskatalog und seinen generierten Schlüsseln behalten die Auswahl der übrigen Dateien bei. Bei reinen Textänderungen laufen die Smoke-Tests.

Die Layoutprüfung `layout-guard.spec.ts` öffnet alle Seiten und Hauptdialoge mit den Demo-Rollen bei 390 px und 1440 px und schlägt fehl, wenn die Seite seitlich scrollt oder etwas abgeschnitten ist. Ihre Fälle tragen `@layout` und das Modul-Tag und laufen deshalb bei Änderungen am jeweiligen Modul mit; einzeln mit `--grep @layout`. Eine neue Seite erhält dort einen Schritt (siehe `docs/design-system/responsive-review.md`).

In der Schweiz entspricht der Nachtlauf 02:17 Uhr im Winter und 03:17 Uhr im Sommer.

Die vollständigen lokalen Befehle bleiben `pnpm test:e2e` und, mit laufendem Testbackend, `pnpm --filter @clinks/web test:e2e:remote`.
