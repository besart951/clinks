# Von der Eingabe zum wiedergefundenen Eintrag

Die [Prüfung #564](https://github.com/besart951/clinks/issues/564) vom 15. Dezember 2026 folgt den Wegen durch die Web-App mit befüllten Demomandanten. Entscheidend war, ob jemand nach dem Erfassen, Ändern oder Entfernen noch weiss, was passiert ist und wie es weitergeht.

## Wo die Bedienung ins Stocken geriet

**Abbrechen konnte den Entwurf kosten.** In Windows-Chrome habe ich einen Termin betitelt, Escape gedrückt und die Frage «Änderungen verwerfen?» abgebrochen. Das Formular war weg. Dasselbe passierte bei Aufgaben und neuen Mails. Die Formulare bleiben jetzt während der Rückfrage geöffnet. Abbrechen führt zu den bisherigen Eingaben zurück. Erst «Verwerfen» schliesst den Entwurf. Auch Kontaktformular und Spitex-Reserve verwenden diese Steuerung.

**Eine Person verschwand aus der Liste, in der sie erfasst wurde.** Über «Neue:r Patient:in» liess sich eine Firma wählen oder die Rolle abwählen. Dann war die Person als Kontakt vorhanden, aber in Physio nicht auffindbar. Der Einstieg über Physio oder Spitex legt jetzt eine Person mit der passenden Rolle an. Die Überschrift benennt die Akte, der Hinweis erklärt das Pflichtfeld und wo die Person ebenfalls zu finden ist. Die allgemeine Kontakterfassung bleibt flexibel.

**Der Filter versteckte die eben erfasste Ausgabe.** Mit «Verbucht» als Filter war nach dem Speichern einer offenen Ausgabe nur die Erfolgsmeldung zu sehen. Das verleitet zur doppelten Eingabe. Jetzt nennt die Liste den ausgeblendeten Eintrag. «Ausgabe anzeigen» setzt die Filter zurück, scrollt zur Ausgabe und fokussiert sie. Das gilt auch beim Verbuchen unter «Offen». Datum und Status sind auf dem Handy direkt in der Zeile sichtbar. Eine falsche Belegauswahl lässt sich vor dem Speichern entfernen.

**Platzhalter konnten Text aus einem anderen Entwurf einfügen.** Nach einem abgebrochenen Betreff fügte «Vorname» den alten Betreff in die nächste Vorlage ein. Jede Vorlage beginnt jetzt mit einem eigenen Einfügeziel. Ohne vorherige Auswahl landet der Platzhalter im Nachrichtentext. Ausgaben und Mailvorlagen fragen vor dem Verwerfen nach. Beim Schreiben einer Mail kann man weiterarbeiten, verwerfen oder den Entwurf speichern. Da der Entwurf keine Dateien enthält, erscheint bei ausgewählten Anhängen vor dem Speichern ein Hinweis.

**Eine Lesestörung klang wie ein fehlgeschlagener Speichervorgang.** Scheitert ein Abruf ohne Verbindung, empfiehlt die App jetzt, die Daten später erneut zu laden. Der API-Client unterscheidet Lesen und Schreiben. Der Test für diese Unterscheidung läuft auf Client-Ebene.

## Rundgang durch die Arbeitsbereiche

Die Tabelle nennt pro Bereich exemplarische Bedienhandlungen. Die Prüfung umfasste Listen, ausgefüllte Detailansichten und geöffnete Dialoge in beiden Bildschirmgrössen. Fachliche Aktionen wurden dort ausgeführt, wo sie vorgesehen sind. Nicht jede Aktion wurde mit jeder Rolle und Bildschirmgrösse kombiniert.

| Bereich                        | Geprüfter Weg                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Anmeldung, Start und Mandanten | Passwort zurücksetzen, zur Adresse zurückkehren, erste Praxis mit Team anlegen, Mandant wechseln, verfügbare Module und Zugriffsrechte prüfen                |
| Kontakte                       | Person anlegen, Akte öffnen, Adressen und Beziehungen ändern, Rollen und Merkmale zuordnen, gelöschte Akte verlassen                                         |
| Kalender                       | Termin erfassen, geplanten Einsatz öffnen, Zeitraum und Dauer ändern, nach abgebrochenem Schliessen weiterschreiben                                          |
| Aufgaben                       | Karte mit Status anlegen, trotz Suche finden, ändern, löschen und zurückholen                                                                                |
| Mail und Newsletter            | Vorlage erstellen, lesen, ändern, löschen und zurückholen, Platzhalter und Anhänge wählen, Versand zurücknehmen, Entwurf öffnen, Abmeldung prüfen            |
| Dokumente                      | Ordner anlegen und verschieben, Dateien auswählen, Duplikate erkennen, Dateivorschau prüfen, Freigabe öffnen                                                 |
| Verträge                       | Vorlage bearbeiten, Vertrag ausstellen, gegenzeichnen, Link widerrufen und Gastansicht prüfen                                                                |
| Finanzen                       | Rechnung mit QR-Zahlteil ausstellen, Zahlungen zuordnen, Mahnung vorbereiten, Ausgabe unter aktivem Filter anlegen, bearbeiten, löschen und wiederherstellen |
| Auswertungen                   | Umsatz, offene Posten und Auslastung lesen, Monatswerte aufklappen, zur Buchhaltung wechseln                                                                 |
| Zeiterfassung                  | Stempeln, Zeiten und Spesen ergänzen, Woche abgeben, Freigabe und Lohnexport prüfen                                                                          |
| Physio                         | Person erfassen, Akte und Rückweg zur Liste prüfen, Behandlung, Vertrag und Abrechnung aufrufen                                                              |
| Spitex                         | Klientin anlegen, Einsatz planen, Reserve ordnen, Pflegeleistungen dokumentieren, Monatsabschluss prüfen                                                     |
| Videothek                      | Fassungen veröffentlichen, Playlist umordnen, Angebotsänderung und Pause, Speicherauswahl und Einzelkopie prüfen                                             |
| Einstellungen und Buchung      | Profil mit Rückgängig ändern, Team und Rollen bearbeiten, Firma und Mail konfigurieren, Buchungsregeln einstellen                                            |
| Navigation und Aktivität       | Suche, Tastatur und mobile Navigation, rollenabhängige Aktionen und Protokoll nach dem Öffnen einer Akte prüfen                                              |

## Aussagekraft

- Windows mit Chrome und Playwright, Desktop mit 1440 × 900 Pixeln, mobile Ansicht mit 390 × 844 Pixeln und Touch-Emulation. Einzelne vorhandene Tests prüfen weitere Breiten. Das ist eine Prüfung der Web-App. Physische Mobilgeräte, native Apps und beobachtete Kundensitzungen waren nicht Teil des Rundgangs.
- Vor der Korrektur bestanden in Windows-Chrome 281 von 283 Fällen sofort. Eine Anmeldung überschritt das Zeitlimit, beim Zahlungsimport fehlte die lokale XML-Testdatei in der Windows-Kopie. Beide Wiederholungen bestanden. Der ergänzende Chromium-Lauf unter Linux bestand 306 Fälle, zwei wurden übersprungen. Die Läufe überschneiden sich.
- Nach der Korrektur bestanden am gebauten Web-Client in Windows-Chrome 36 Fälle, einschliesslich aller 14 neuen. Die zwei Tests zu Medienbestellungen laufen nur mit der API. Der ergänzende Chromium-Lauf bestand alle 52 Fälle mit den Layoutprüfungen aller Bereiche und den betroffenen Bedienwegen. Bei der mobilen Stichprobe per Touch wechselte der Fokus nach «Ausgabe anzeigen» zum richtigen Eintrag, bei der Rückfrage zum Verwerfen lag er auf «Abbrechen».
- Die 14 neuen [Bedienprüfungen](../../apps/web/test/e2e/crud-flow.spec.ts) verfolgen Eingaben bis zur Rückkehr, auch nach Abbruch der Rückfrage. Der [Reservetest](../../apps/web/test/e2e/spitex-reserve.spec.ts) prüft zusätzlich die Reihenfolge nach dem Abbrechen.
- Demodaten, simulierte Zustellungen und lokale Browserprofile. Keine echten Sendungen, Buchungen, Zahlungsvorgänge oder Änderungen an Kundendaten. Die [offene Synchronisationsfrage #558](https://github.com/besart951/clinks/issues/558) ist getrennt zu beurteilen.
