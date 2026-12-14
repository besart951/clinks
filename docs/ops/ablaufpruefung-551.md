# Aufgaben, Kontakte und Mandantenwechsel im Browser

Prüfung vom 15. Dezember 2026 für [#551](https://github.com/besart951/clinks/issues/551). Die grössten Brüche traten unmittelbar nach dem Speichern und Löschen auf. Eine kurze Erfolgsmeldung allein half wenig, wenn die neue Karte ausser Sicht lag oder die gelöschte Akte offen blieb.

## Vom Erfassen bis zum Rückgängigmachen

| Schritt                        | Beobachtung in Playwright                                                    | Änderung und Prüfkriterium                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aufgabe erstellen              | Im Kopf stand «Zu erledigen», obwohl «In Arbeit» gewählt war.                | Die Beschreibung folgt dem gewählten Status. Ohne Titel ist Speichern gesperrt. Status und Priorität stehen nebeneinander, das Datum hat eine eigene Zeile.          |
| Ergebnis finden                | Auf dem Handy war nach dem Speichern weiter «Ideen» zu sehen.                | Das Board zeigt und fokussiert die neue Karte in «In Arbeit». Ein aktiver Filter bleibt bestehen. Blendet er die Karte aus, bietet eine Meldung das Öffnen an.       |
| Aufgabe bearbeiten             | Kommentare und Aktivität verdrängten die Felder für die eigentliche Planung. | Auf dem Handy folgen Status, Fälligkeit und Zuständigkeit direkt auf die Aufgabenbeschreibung und Checkliste. Die Änderung ist nach dem Speichern im Titel ablesbar. |
| Aufgabe löschen                | Die Bestätigung liess offen, welche Aufgabe betroffen ist.                   | Sie nennt den gespeicherten Titel. Nach «Rückgängig» ist die umbenannte Karte wieder da.                                                                             |
| Kontakt bearbeiten und löschen | Die Aktivität meldete die Löschung, die Akte blieb stehen.                   | Der Dialog nennt den aktualisierten Namen. Nach Erfolg öffnet sich die Liste. «Rückgängig» stellt den geänderten Kontakt wieder her.                                 |

## Was bei Wartezeit und fehlender Verbindung sichtbar ist

- **Anmeldung.** Mit pausiertem lokalem PowerSync blieb der Browser beim Versuch über 30 Sekunden auf der Anmeldung. Ein kurzer Unterbruch liess sich auf beiden Breiten wieder auflösen. Nach zwei Sekunden erklärt die Anmeldung die Wartezeit. Der wiederholbare Test verzögert dazu gezielt die Mandantenauswahl. Ein dauerhafter Ausfall erfordert weiterhin eine funktionierende Verbindung.
- **Spitex.** Zwei gefüllte Mandanten mit je einer anderen Person durchlaufen A → B → A. Die jeweils andere Person darf in der Leistungsliste nicht erscheinen. Eine leere lokale Liste vor dem ersten Abgleich erhält einen Ladehinweis. Erst nach dem Abgleich zeigt der Vormonat die echte Leermeldung. Die frühere kurzzeitige Meldung «Kein Zugriff» liess sich beim Wechsel nicht reproduzieren.
- **Offline bearbeiten.** Die Aufgabe bleibt nach Neuladen auf dem Gerät sichtbar. Die Meldung nennt den lokalen Speicherort. Ein Wechsel mit ausstehender Änderung wird abgefangen. Nach Wiederverbindung beobachtet der Test genau einen erfolgreichen Schreibvorgang mit dem geänderten Titel und prüft den Inhalt nach erneutem Wechsel in beide Richtungen.
- **Rollenentzug.** Ein vollständig getrenntes Gerät kennt den Entzug noch nicht und zeigt die zuvor synchronisierten Daten. Nach Wiederverbindung verschwinden die betroffenen Leistungen. Beim Entzug im verbundenen Zustand verschwinden sie ebenfalls. Der ausdrückliche Hinweis «Kein Zugriff» wurde nach Neuladen bzw. erneuter Anmeldung geprüft. Das ist keine Zusage einer sofortigen Fernlöschung auf einem getrennten Gerät.
- **Dokumente.** Nach Offline-Upload zeigt das zweite Browserprofil das Original «Termin bestätigt» (17 Byte), die Änderung «Zweite Version» (14 Byte) und nach der Wiederherstellung wieder das Original als dritte Fassung. Die Prüfung wartet auf die lokale Dateigrösse und liest danach den tatsächlichen Inhalt. Der frühere Unterschied zwischen Versionsliste und sofort geöffneter Vorschau bleibt in [#558](https://github.com/besart951/clinks/issues/558) separat erfasst.

## Prüfrahmen

Playwright mit Chrome unter Windows für die sichtbaren Arbeitsschritte in der Demo, zusätzlich Chromium unter WSL mit 1440 × 900 und 390 × 844 Pixeln. Die API-Prüfung für den schmalen Bildschirm verwendet Touch-Emulation. Die Testfälle für Aufgaben und Kontakte liegen in `office-layout.spec.ts`, der Wechseltest in `remote-sync.ts` und die Dokumentprüfung in `remote.spec.ts`.

Alle Daten sind erfunden. API, PostgreSQL, PowerSync, versionierter Objektspeicher und Mailpit liefen lokal isoliert. Der Durchgang umfasst die genannten Abläufe der Web-App. Echte Telefone, native Apps, andere Browser-Engines und die Beobachtung von Kundinnen und Kunden stehen für diese Änderungen aus.
