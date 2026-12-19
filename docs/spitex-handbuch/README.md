# CLinks Spitex für Inhaberinnen und Inhaber

Die Ausgabe vom Dezember 2026 zeigt den Arbeitsbereich «Stille Spitex Seeland» mit erfundenen Personen und Geschäftsdaten. Die Ansichten hängen von den gebuchten Modulen und den Rollen ab.

| PDF                                                             | Verwendung                                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [Inhaberhandbuch](ausgabe/CLinks-Spitex-Inhaberhandbuch.pdf)    | 60 Seiten im A4-Querformat mit 16 Kapiteln. Klicke auf dem Titelblatt zum Inhaltsverzeichnis oder öffne die Lesezeichen. |
| [Schnellübersicht](ausgabe/CLinks-Spitex-Schnelluebersicht.pdf) | Zwei A4-Seiten mit den wichtigsten Menüwegen und den Seitenzahlen im Handbuch. Für den Arbeitsplatz beidseitig drucken.  |
| [Checklisten](ausgabe/CLinks-Spitex-Checklisten.pdf)            | Vier ausfüllbare, druckbare A4-Blätter für die Einrichtung, den Tag, die Woche und den Monatsabschluss.                  |

Für die erste Tour helfen die Seiten 24 bis 34. Auf Seite 25 stehen Einzelbesuch, Tagesabstand und Wochenrhythmus nebeneinander. Der Schnellzugriff auf Seite 59 führt zu 16 häufigen Aufgaben. Seite 60 hilft bei fehlenden Einsätzen und anderen Problemen.

Die Checklisten lassen sich im PDF-Programm ausfüllen. Mit der Tabulatortaste springst du zum nächsten Feld und mit der Leertaste setzt oder entfernst du einen Haken. Speichere für jeden Durchgang eine eigene Kopie. Die Angaben bleiben im Dokument und werden nicht in CLinks übernommen. Halte Angaben zur Pflege in der dafür vorgesehenen Akte fest.

## Ausgabe aktualisieren

Die Texte und Bildausschnitte stehen in `seiten.py`, die Sonderseiten in `handbuch.py`, die beiden Kurzfassungen in `kurz.py` und das gemeinsame Layout in `layout.py`. Die Web-Aufnahmen liegen in `bilder/`. Die beiden [Ansichten der mobilen App](../../apps/mobile/README.md) stammen aus dem bestehenden Bestand unter `docs/prototypes/`.

Nach `pnpm install` stehen die Geist-Schriften lokal bereit. Die PDFs lassen sich mit Python 3.13 aus dem Projektstamm ohne laufenden Webserver erstellen.

```sh
python3.13 -m venv /tmp/clinks-handbuch
. /tmp/clinks-handbuch/bin/activate
python -m pip install -r docs/spitex-handbuch/requirements.txt
python -B docs/spitex-handbuch/erstellen.py
```

Der letzte Befehl erstellt alle drei PDFs in `ausgabe/`, prüft Seitenumfang, Lesezeichen, Text und interne Verweise und legt Kopien in `output/pdf/` ab. Bei einer geänderten Seitenfolge auch die Seitenverweise in den Sonderseiten und den beiden Kurzfassungen anpassen.

## Bilder erneuern

Nur die lokale Demo verwenden. In einem ersten Terminal aus dem Projektstamm ohne gesetzte `VITE_API_URL` starten.

```sh
pnpm --filter @clinks/web build
pnpm --filter @clinks/web exec vite preview --host 127.0.0.1 --port 15176 --strictPort
```

Im zweiten Terminal die virtuelle Umgebung aktivieren und Chromium starten lassen. Alternativ verweist `CHROME` auf eine vorhandene Chromium-Datei.

```sh
. /tmp/clinks-handbuch/bin/activate
python -m playwright install chromium
python -B docs/spitex-handbuch/aufnahmen.py
```

Das Skript verwendet isolierte Browserkontexte und eine feste Beispielwoche. Für fehlende Arbeitszeiten springt die Beispieluhr auf Donnerstag. Die Gruppe `auto` stellt die beiden internen Meldungen der Hintergrunddienste in den flüchtigen Demodaten nach. Für einzelne Abläufe genügt etwa `python -B docs/spitex-handbuch/aufnahmen.py serien freigabe`. Die Aufnahmen und die zugehörigen Textansichten liegen danach in `output/playwright/spitex/`. Nur geprüfte PNGs nach `docs/spitex-handbuch/bilder/` übernehmen. Die Beschriftungen und Pfeile werden erst im PDF eingezeichnet. Ihre Koordinaten beziehen sich auf eine proportional auf höchstens 476 × 327 Punkte verkleinerte Vorschau.

Vor der Freigabe alle Seiten mit Poppler rendern. Kontrolliere kleine Beschriftungen, Pfeile, Bezeichnungen, Demodaten und die gedruckten Seitenzahlen. Bei neuen Aufnahmen besonders auf Ladezustände und eingeblendete Hinweise achten.

```sh
mkdir -p tmp/pdfs
for file in output/pdf/CLinks-Spitex-*.pdf; do
  pdftoppm -scale-to 1400 -png "$file" "tmp/pdfs/$(basename "$file" .pdf)"
done
```
