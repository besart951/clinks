# Bedienung bei wenig Platz und mit Tastatur

[Aufgabe #636](https://github.com/besart951/clinks/issues/636) · [Gesamtabnahme](https://github.com/besart951/clinks/issues/634)

## Bildvergleich

| Zustand | Vorher | Nachher |
| --- | --- | --- |
| Wochentage und Zähler | [320 px](vorher320.png) · [390 px](vorher390.png) · [1440 px](vorher1440.png) | [320 px](nachher320.png) · [390 px](nachher390.png) · [1440 px](nachher1440.png) |
| Terminvorschau | [320 px](Vorschau-vorher320.png) · [390 px](Vorschau-vorher390.png) · [1440 px](Vorschau-vorher1440.png) | [320 px](Vorschau-nachher320.png) · [390 px](Vorschau-nachher390.png) · [1440 px](Vorschau-nachher1440.png) |
| Erklärung zur eigenen Sollzeit | [320 px](Sollzeit-vorher320.png) · [390 px](Sollzeit-vorher390.png) · [1440 px](Sollzeit-vorher1440.png) | [320 px](Sollzeit-nachher320.png) · [390 px](Sollzeit-nachher390.png) · [1440 px](Sollzeit-nachher1440.png) |
| Einheit bei ausgeschalteter Erinnerung | [390 px](Einheit-vorher390.png) · [1440 px](Einheit-vorher1440.png) | [390 px](Einheit-nachher390.png) · [1440 px](Einheit-nachher1440.png) |
| Verkaufsoption in der Videothek | [320 px](Hinweis-vorher320.png) · [390 px](Hinweis-vorher390.png) · [1440 px](Hinweis-vorher1440.png) | [320 px](Hinweis-nachher320.png) · [390 px](Hinweis-nachher390.png) · [1440 px](Hinweis-nachher1440.png) |
| Stammdaten neben der Seitenleiste | [1024 px](Stammdaten-vorher1024.png) | [1024 px](Stammdaten-nachher1024.png) |
| Geschützte Rolle und Duplizieren | [1024 px](Rollen-vorher1024.png) | [1024 px](Rollen-nachher1024.png) |
| Vorzeichen der Abweichung im Spitex-Monat | [360 px](Abweichung-vorher360.png) | [360 px](Abweichung-nachher360.png) |

Weitere Ansichten zeigen den [geöffneten Tag](offen390.png) und die [Wochenwahl](Vorschau-offen390.png).

## Reproduzieren

Mit den Beispieldaten von Stille Physio den November 2026 öffnen. Am 24. November liegen mehrere Termine. In der Desktopansicht sind alle sechs Kalenderwochen dieses Monats gleichzeitig sichtbar.

| Ablauf | Geprüftes Verhalten |
| --- | --- |
| Monat | Wochentage und Symbole überlappen sich bei 320, 390, 768, 1024 und 1440 px nicht. Die Schaltfläche für weitere Termine führt in den Tag. Auf schmalen Geräten bleibt auch der letzte Tag durch Scrollen erreichbar. |
| Tagesansicht | Mit Tab eine Zeitspalte betreten. Mit den Pfeiltasten oder Pos1 und Ende Termine wählen. Tab verlässt die Spalte. Alt mit den Pfeiltasten zur Änderung der Dauer bleibt erhalten. Die Vorschau passt bei 320 und 390 px ins Fenster. Escape schliesst sie. |
| Datumswahl | Beim Wechsel von 1440 × 900 auf 720 × 450, 320 × 700 und 1024 × 900 bleibt jeweils ein Auslöser erreichbar. Das entspricht unter anderem dem verfügbaren Platz bei doppelter Vergrösserung am Desktop. |
| Aufgaben | In der Ansicht «In Arbeit» mit Tab eine Karte wählen, mit Alt und Pfeil nach links verschieben. Der Fokus folgt in die sichtbare Zielspalte. Wieder am Desktop sind alle Spalten erreichbar. |
| Suche | Mit Strg und K öffnen, «Anna» eingeben. Das Suchfeld verweist auf die sichtbare Ergebnisliste und bei der Pfeilnavigation auf den aktiven Treffer. Escape schliesst den Dialog. |
| Meldungen | Das gewählte Farbschema gilt auch für die Rückmeldung. Die Schaltfläche zum Schliessen hat am Desktop 24 und bei grobem Zeiger 32 CSS-Pixel Kantenlänge. |
| Wochenauslastung | Über «Weitere Optionen» die Wochenauslastung im Spitex-Teamplan öffnen. Der Hinweis neben der eigenen Sollzeit bricht selbst in der einzeiligen Tabellenzelle vollständig um. Escape schliesst den Hinweis. Die Tabelle bleibt geöffnet. Verschwindet das zugehörige Symbol nach einem Grössenwechsel aus dem Bild, schliesst sich der Hinweis ebenfalls. |
| E-Mail | Bei ausgeschalteten Erinnerungen bleibt die Einheit «Std.» auf der hellen und dunklen Fläche lesbar. Die Messung verlangt mindestens 4,5 zu 1. |
| Demodaten | Bei 720 × 450 px passt das Entwicklermenü in den sichtbaren Bereich. Die Rückfrage zum Zurücksetzen lässt sich abbrechen. |
| Kontakt | Bei 900, 1024 und 1152 px stehen die Feldnamen bei wenig Platz über den Werten. Name, Datum und Sprache bleiben lesbar. Die E-Mail- und Telefonsymbole bleiben untereinander. |
| Rollen | Bei 1024 px wechselt die Rollenliste in eine Auswahl. Schloss und «Duplizieren» bleiben getrennt. Die Kopie enthält den Rollennamen. |
| Monatsleistungen | Auf dem Handy bleiben Vorzeichen, Prozentwert und Einheit zusammen. Die Auswahl und der Abschluss mit Begründung funktionieren weiterhin. |
| Verkaufsoption | Bei 320 und 390 px öffnet der Infoknopf einen lesbaren Hinweis über die verfügbare Breite. Escape schliesst ihn. Ohne Ankerpositionierung erscheint der Hinweis am unteren Rand. |
| Termin ändern | Den Termin durch Ziehen verlängern und mit Alt und Pfeil nach oben den Beginn ändern. Bei 550 ms simulierter Verzögerung bleiben beide Änderungen auch nach dem Neuladen erhalten. Ein Konflikt bricht darauf aufbauende Änderungen ab und lädt den aktuellen Stand. |

Die Tests [Zeitänderungen](../../../../apps/web/test/retime.test.ts), [Stammdaten](../../../../apps/web/test/e2e/contact-detail.spec.ts), [Rollen](../../../../apps/web/test/e2e/role-filters.spec.ts) und [Monatsabschluss](../../../../apps/web/test/e2e/care-services.spec.ts) sichern diese Fälle ab.

Acht neue Tests zur Bedienung stehen in [accessible-interactions.spec.ts](../../../../apps/web/test/e2e/accessible-interactions.spec.ts). Zwei Fälle in [visual-contrast.spec.ts](../../../../apps/web/test/e2e/visual-contrast.spec.ts) prüfen die Stundenangabe. Lokal mit `pnpm --filter @clinks/web exec playwright test accessible-interactions.spec.ts visual-contrast.spec.ts` ausführen.

## Prüfung der automatischen Hinweise

Beim Scrollen meldete axe an zwei Zwischenpositionen teilweise verdeckte Ziele. Im Kalender war der Tagesknopf angeschnitten, im Rechnungseditor die Schaltfläche «Hinzufügen». Beide Fälle wurden in Chromium mit Touch-Emulation bei 320 und 390 px überprüft. Nach dem Scrollen in den sichtbaren Bereich sind die Ziele 56 beziehungsweise 32 px hoch, nehmen Zeigereingaben an und lösen dort keine erneute Grössenwarnung aus. Auch der letzte Sonntag im Monat lässt sich an der schwebenden Aktion vorbeiscrollen.

Die visuelle Prüfung mit Beispieldaten und die automatischen Prüfungen ergänzen sich. Die Ergebnisse beziehen sich auf den Browser und simulierte Fenster- und Zeigergrössen. Eine Abnahme mit physischen Geräten und assistiven Technologien steht separat aus.
