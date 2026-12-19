# Kompakte Webansichten

Die [Kontaktdetails](https://github.com/besart951/clinks/pull/576) sind die Referenz für Dossiers und Detailseiten. In Listen, Kalendern, Tabellen und Editoren hat der Arbeitsablauf Vorrang. Die [Bildvergleiche](web-abnahme.md) zeigen, wie sich dieses Muster in den verschiedenen Modulen anwenden lässt.

## Fläche und Lesbarkeit

Die verbindlichen Werte liegen in [app.css](../../apps/web/src/app.css). Komponenten verwenden die semantischen Farbvariablen des gewählten Schemas. Gastseiten behalten das Firmenbranding und die für ihre Einbettung vorgesehenen Stile.

| Verwendung | Hell | Dunkel |
| --- | --- | --- |
| Hintergrund `--background` | `#fff` | `#000` |
| Karte `--card` | `#fff` | `#141414` |
| Navigation `--sunken` | `#f6f6f8` | `#0e0e0e` |
| Menü `--popover` | `#fff` | `#1e1e1e` |
| Text `--foreground` | `#09090b` | `#fafafa` |
| Beschriftung `--muted-foreground` | `#66666f` | `#b5b5b5` |
| Feine Trennung `--border` | `#dcdce1` | `#333` |
| Aktion und Fokus `--primary`, `--ring` | `#114cbf` | `#87b1fd` |

Blau kennzeichnet die Hauptaktion, eine Auswahl oder den Fokus. Statusfarben unterstützen ein verständliches Wort oder Symbol. Bei Personenfarben im Kalender trägt der Rand die volle Farbe. Für die Uhrzeit muss der Kontrast auch mit sehr hellen oder dunklen Personenfarben reichen.

Beschriftungen, Zähler und Einheiten als normalen Text prüfen. Das Ziel für kleinen Text ist ein Kontrastverhältnis von mindestens 4,5 zu 1 zur tatsächlichen Fläche. Überlagerung, Transparenz und ein veränderter Hintergrund können den Kontrast vermindern. Die Messung in [visual-contrast.spec.ts](../../apps/web/test/e2e/visual-contrast.spec.ts) deckt ausgewählte deckende Farben ab.

Bei nativen Auswahlfeldern einmal einen Wert wählen und ihn in der geschlossenen Auswahl prüfen. WebKit kann die Fläche selbst zeichnen, auch wenn die berechneten CSS-Farben ausreichenden Kontrast ergeben. Die App hält deshalb `color-scheme` auf dem Wurzelelement mit der gewählten Palette synchron. Beim Prüfen einmal die App auf Hell und das System auf Dunkel stellen und danach umgekehrt. Bei der separat eingebetteten Buchung mit den Systemeinstellungen Hell und Dunkel prüfen. Das Formular folgt der Systemeinstellung ohne Zugriff auf die gespeicherte Farbauswahl der App.

## Ansichten aufbauen

| Aufgabe | Bausteine und Verhalten |
| --- | --- |
| Eine Person oder einen Vorgang erkennen | `DetailHeader`, `PageHeader` oder `RecordSummary` zeigen Identität, wichtigsten Kontext und eine Hauptaktion. Seltene Aktionen gehören ins Menü. Abweichungen als Badge zeigen. |
| Angaben gruppieren | `AccordionSection`, `SettingsCard` und `SideCard` nach Aufgabe wählen. Ein Symbol, Titel und zugehörige Aktionen auf eine Achse setzen. Ein feiner Trenner grenzt die Kopfzeile ab. Für Abstand, Titelschrift und Radius gelten `--detail-gap`, `--detail-title` und `--detail-radius`. |
| Angaben bearbeiten | `AttributeList` und `InlineField` richten Werte über mehrere Karten gleich aus. Beim Anklicken eines editierbaren Werts beginnt die Bearbeitung. Enter, Tab und Fokusverlust versuchen zu speichern. Escape verwirft den Entwurf. Gespeicherten und bearbeiteten Wert im gleichen Format vergleichen. Unveränderte Daten erzeugen keine Bestätigung. Fehler bleiben am Feld. Zusammengehörende Werte erhalten eine gemeinsame Speichern-Aktion. |
| Daten übernehmen | `CopyValue` für häufig benötigte Nummern, Adressen und Kontaktpunkte einsetzen. Stift, Kopieren, Telefon oder E-Mail und Menü haben je eine feste Position. Die Rechte für Anzeige und Kopie gelten auch bei maskierten Werten. |
| Masseinheit auswählen | Die Zahl und die Auswahl rechts davon bilden ein gemeinsames Feld. Beide müssen mitsamt dem Pfeil innerhalb der Umrandung bleiben. An einem Gerät mit Touch werden beide Teile gemeinsam höher. Die Auswahl erhält eine eigene zugängliche Beschriftung und ist nach der Zahl mit Tab erreichbar. |
| Lange Listen oder Tabellen vergleichen | `FilterBar`, `ResponsiveTable` und `RowActions` verwenden. Zahlen und Beträge ausrichten. Auf dem Handy bekommen Datensätze kompakte Zeilen oder Karten. Vergleichstabellen können innerhalb eines benannten, per Tastatur erreichbaren Bereichs scrollen. |
| Termine und Aufgaben planen | Raster und Board behalten ihre räumliche Ordnung. Tab erreicht die aktive Spalte. Innerhalb einer Zeitspalte navigieren die Pfeiltasten sowie Pos1 und Ende. Nach einer Verschiebung folgt der Fokus der Karte. |
| Erläuterung oder Dialog öffnen | `Toggletip` für kurze Erklärungen, Dialog oder Seitenbereich für eine Aufgabe. Lange Hinweise umbrechen. Escape schliesst die oberste Ebene. Nach dem Schliessen den Auslöser oder den logischen nächsten Schritt erreichen. |

### Folgen einer Aktion bestätigen

Die Rückfrage muss beim Auslösen auch dann sichtbar sein, wenn die Schaltfläche unter einer langen Liste in einer festen Leiste steht. Ein kurzer Dialog nennt den Gegenstand und die Auswirkungen. Bei «Alle Fassungen sperren» sind das die betroffenen Pläne und Angebote. Die Bestätigung bleibt gesperrt, bis die Folgen ermittelt sind. Verlinkte Pläne bleiben erreichbar.

- Beim Öffnen liegt der Fokus auf «Abbrechen». Escape schliesst die Rückfrage und führt zur auslösenden Schaltfläche zurück.
- Beide Schaltflächen sollen auf derselben Höhe stehen. Im Hochformat dürfen sie untereinander stehen. Ihre Höhe auch mit Touch-Eingabe prüfen, im Querformat zusätzlich die verbleibende Fläche für den Text.

### Einen Eingabefehler korrigieren

Nach einer abgelehnten Eingabe muss die Person wissen, was sie ändern kann. Bei einem falschen Bestätigungscode kehrt der Fokus zum Feld zurück. Der Hinweis steht direkt darunter. `aria-invalid` und `aria-describedby` verknüpfen ihn mit dem Feld, solange er gilt.

- Den Code ändern und vor dem nächsten Absenden prüfen, ob die alte Meldung und ihre Feldzuordnung verschwunden sind. Falls eine allgemeine Hilfestellung zum Feld gehört, ist sie wieder erreichbar.
- Während der Prüfung einen anderen Wert eingeben. Eine verspätete Ablehnung der ersten Eingabe darf die neue Eingabe nicht als ungültig markieren. Übergreifende Meldungen wie ein abgelaufener Link bleiben sichtbar.
- Bei einem Sprachwechsel die Eingabe, den aktuellen Schritt und die Fehlermeldung in der gewählten Sprache kontrollieren. Der Wechsel darf keine weitere Übermittlung auslösen. Von der Praxis erfasste Texte bleiben in ihrer ursprünglichen Sprache.

### Breiten mit geöffneter Navigation

Bei einer Tabelle dieselben Einträge in breiter und schmaler Darstellung vergleichen. Dazu die letzten Zahlen, Statusangaben und Aktionen am Ende der Liste heranziehen. Bei einer variablen Spaltenauswahl wie im Lohnexport eine Zusatzspalte einblenden und wieder ausblenden.

Die Breite der Karte bestimmt, ob Beschriftung und Wert nebeneinander passen. Bei 1024 px bleibt neben Menü und Seitenkarten unter Umständen weniger Platz als bei 768 px. Für diese Fälle die Breite des umschliessenden Elements mit einer Container-Abfrage prüfen. Die Navigation während des Tests auch auf- und zuklappen.

- Namen, Datumsangaben und Identifikationsnummern müssen lesbar bleiben. Bei wenig Platz zuerst die Feldbezeichnung über den Wert setzen. Lange Freitexte und E-Mail-Adressen dürfen umbrechen. Vorzeichen, Betrag und Einheit zusammenhalten. In der Kalenderwoche gehören Kürzel und Nummer zusammen. Uhrzeiten auch mit AM und PM prüfen. Gemeinsame Spalten richten die folgenden Namen und Aktionen unabhängig von der Länge der Uhrzeit aus.
- Im Zeitraster hängt der verfügbare Platz von der Dauer und von parallelen Terminen ab. Die Länge des Blocks auf der Zeitachse bleibt massstäblich. Wenn der Name zu wenig Platz hat, die Initialen zeigen. Eine Uhrzeit nur vollständig anzeigen. In der Vorschau und im zugänglichen Namen bleiben Beginn, Ende und Name lesbar. Mit einem kurzen Einsatz, einem parallelen Termin und allen drei Dichten testen.
- Die Mitte einer anklickbaren Zeile muss auch nach dem Einblenden von Bearbeitungsaktionen die Zeile öffnen. In schmalen Listen können die Aktionen am Rand auf zwei Zeilen verteilt werden. Mit der Maus vom benachbarten Eintrag direkt auf die Mitte wechseln und klicken.
- Bei raschen Eingaben den zuletzt gewählten Stand nach dem Speichern und nach erneutem Öffnen kontrollieren. Das gilt auch beim Wechsel von Ziehen zu Tastatur oder von Tab zum nächsten Feld.
- Eine Akte öffnen und eine Aktion am Seitenende direkt betätigen, während weitere Daten eintreffen. Der Knopf muss bis zum Loslassen am selben Ort bleiben. Bei zunächst leeren Bereichen die Inhalte erst nach dem Laden einblenden und die manuelle Auswahl respektieren.

### Wie die Referenz im Alltag funktioniert

- Die Hauptadresse steht in den Stammdaten. Zusätzliche Adressen lassen sich aufklappen. Ein leerer optionaler Bereich erscheint über die passende Hinzufügen-Aktion.
- Bei E-Mail und Telefon hat der Klick auf den Wert dieselbe Funktion wie beim Namen. Die zugehörige Kommunikationsaktion bleibt separat. Bei Maus und Tastatur genügen eingeblendete Zusatzaktionen, auf Touch müssen sie ohne Hover erreichbar sein.
- «Versicherung & Abrechnung» richtet sich nach den zugänglichen Dossiers. Sind beide verfügbar, wechselt die Person zwischen Spitex und Physio. Berechtigte können eine maskierte AHV-Nummer direkt kopieren. Lesende sehen Werte gemäss ihren Rechten. Geschützte Inhalte gehören weder in Hilfetexte noch in eine Kopieraktion ohne Berechtigung.

## Vor der Abnahme

1. Mit denselben Testdaten den Ausgangszustand und die Änderung bei 1440 × 900 und 390 × 844 px aufnehmen. Das geöffnete Formular, den Dialog oder den nächsten Arbeitsschritt mitprüfen. Laufende Ladeanzeigen abwarten.
2. 320, 768 und 1024 px sowie wenig Höhe prüfen. 720 × 450 px entsprechen der verfügbaren Fläche bei 200 Prozent Vergrösserung eines 1440 × 900 px grossen Fensters. Das Fenster bei geöffnetem Menü verändern. Kopfzeile, Fussnavigation und feste Aktionen dürfen das fokussierte Ziel nicht verdecken. Wenn mehrere Leisten sichtbar sind, müssen Speicherbestätigungen über der obersten Leiste stehen.
3. Hell und Dunkel, beide Sprachen, lange Werte, leere und befüllte Zustände, Fehler, Tastatur und Touch prüfen. Eine Rolle ohne Schreibrecht testen. Bei lokal verfügbaren Funktionen auch den Offline-Ablauf berücksichtigen.
4. Nur dafür angelegte Testdaten zeigen. Keine produktiven Personenangaben oder nutzbaren Zugangsdaten in Bilder, Dateinamen oder Links übernehmen.
5. Befunde mit der zugehörigen Aufgabe verbinden. Nach jeder Korrektur den Ablauf wiederholen und das neue Bild prüfen. [Webinventar](web-inventar.md), [Layoutprüfung](responsive-review.md), Modultests und `pnpm verify` aktualisieren oder ausführen. Den Nachweis im Entwurf verlinken.

Die Bildprüfung behandelt die Webanwendung einschliesslich der öffentlich zugänglichen Ansichten. Die Geräteabnahme der nativen App läuft separat.
