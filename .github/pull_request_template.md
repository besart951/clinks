Closes #

## Was sich ändert

<!-- Zwei bis vier Sätze aus Sicht der Person, die CLinks benutzt oder betreibt. -->

## Akzeptanzkriterien

<!-- Jedes Kriterium aus dem Issue, mit der Angabe, wie es geprüft wurde. -->

- [ ]

## Prüfungen

<!-- Nur ankreuzen, was wirklich gelaufen ist. Nicht Gelaufenes mit Grund stehen lassen. -->

- [ ] `pnpm verify`
- [ ] `pnpm test:integration` (bei API, Datenbank, Sync)
- [ ] Browsertests der betroffenen Module (`--grep '@<modul>|@smoke'`)
- [ ] Flutter: `dart analyze --fatal-infos`, `flutter analyze`, `flutter test` (bei `apps/mobile`)
- [ ] Eigenes Review nach `clinks-self-review`

## Modern Web Guidance

<!-- Bei HTML, CSS oder Client-JS: angewandte Guides. Sonst «entfällt». Abweichungen von eigenen Regeln nennen. -->

## Bilder

<!-- Bei UI-Änderungen: vorher und nachher, Desktop 1440 px und Handy 390 px, geöffnete Interaktion, synthetische Daten. -->

## Selbst entschieden und offen

<!-- Entscheide ohne Rückfrage, bewusst nicht behobene Befunde, Folge-Issues. -->
