# Betrieb und Abnahme der Videothek

## Physio-Studio und Praxis-Abo

Die Migrationen 0090 bis 0092 ergänzen Trainingseinheiten, die ausdrückliche Zuordnung eines Angebots zum Praxis-Abo und die Aktualisierung einzelner Planpositionen. Alle bisherigen Angebote bleiben zunächst ohne Zuordnung. Ein Klick auf «Änderungen veröffentlichen» erstellt eine gemeinsame Fassung der Playlist und ihrer neuen Aufnahmen. Dafür braucht die Person sowohl Bearbeitungs- als auch Veröffentlichungsrechte. Für eine Playlist aus bereits freigegebenen Videos bleibt die getrennte Prüfung möglich.

### Abnahme in einer isolierten Testpraxis

1. Mit den Beispielen eine Übung in zwei Playlists aufnehmen. Die zweite Verwendung umbenennen, Werte und französische Anleitung anpassen. Über Angebote zurückkehren. Reihenfolge, Auswahl und Eingaben vergleichen. Bei einem gleichzeitigen Schreibversuch muss die Praxis den Stand prüfen können.
2. Mit aktivem Monats- oder Jahresangebot und gültiger Testzahlung die Zuordnungsvorschau öffnen. Anzahl der Abos und betroffene Playlists mit den bisherigen Käufen und persönlichen Freigaben vergleichen. Eine Einmalzahlung und eine zweite Praxis als Gegenproben verwenden.
3. Anna startet im Abo mit zwei Wiederholungen. Eine neue Fassung mit fünf veröffentlichen. «Fortsetzen» bleibt bei zwei, «Neu starten» führt zu fünf. Der persönliche Plan bleibt bei zwei. Nur Annas betroffene Position aktualisieren. Bruno, übrige Positionen, Laufzeiten und persönliche Hinweise müssen unverändert bleiben.
4. «Im Praxis-Abo sichtbar» ausschalten und veröffentlichen. Für eine laufende Einheit bleibt bei gültigem Abo «Fortsetzen» verfügbar. Ein neuer Start ist ausgeschlossen. Nach Ablauf, Erstattung oder fachlicher Sperre den nächsten Wiedergabeabruf prüfen.

Die Dateiübertragung mit echten WebM-Daten, PostgreSQL, FFmpeg und der gemeinsamen Veröffentlichung lässt sich mit `VIDEO_ENCODER=libopenh264 pnpm --filter @clinks/media-pilot exec node playlist-upload.ts` prüfen. Der Browserpilot weiter unten prüft die geschützte Wiedergabe. Die Ein-Datei-Demo arbeitet mit Beispielvideos und löst keine Zahlungen aus.

### Pilotbetrieb und Rücknahme

Vor Freischaltung Praxis, verantwortliche Person, Zeitpunkt und erwartete Zugänge im internen Freigabeprotokoll festhalten. Zunächst nur das geprüfte Angebot einer Pilotpraxis zuordnen. Ohne Bestätigung der Vergleichswerte bleibt das Angebot unverändert. Bei Abweichungen die betroffenen Playlists aus dem Abo nehmen und veröffentlichen. So werden neue Starts angehalten, während gültige laufende Trainings fortgesetzt werden können. Ein fachlich ungeeignetes Video sofort sperren. Keine Fassungen, gekauften Pakete oder persönlichen Rechte löschen. Die erneute Aufnahme erfolgt nach dem Vergleich der betroffenen Zugänge.

## Pilotentscheid je Mandant und Fachbereich

Die Fachverantwortlichen und der Plattformbetrieb führen für jeden Mandanten und Fachbereich ein eigenes Freigabeprotokoll. Es enthält Datum, Softwarestand, getestete Geräte, verantwortliche Personen, aktivierte Funktionen und zugehörige Schweizer Anbieternachweise.

| Pilot                        | Verantwortung                                | Voraussetzungen für die Freigabe                                                                                                                                          |
| ---------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Physio, Behandlungsplan      | Praxisleitung und Datenschutzverantwortliche | Persönliche Freigabe, verifizierte Empfängeradresse, neutrales E-Mail-Verfahren, bestätigte CH-Verarbeitung für Datenbank, Versand und jedes Medienobjekt                 |
| Physio, öffentlicher Katalog | Redaktion und Plattformbetrieb               | Publikation ausdrücklich freigegeben, Rechte an Medien und Untertiteln dokumentiert, freier Gastinhalt bewusst gewählt, Schweizer Auslieferung und Protokollierung belegt |
| Physio, Verkauf              | Praxis als Verkäufer und Plattformbetrieb    | Separater Verkaufsentscheid mit geprüfter Zahlungs-, Support- und Belegkette, Tarif, regionalen Nachweisen, Vertrag und genehmigtem Händlerkonto                          |
| Spitex, interne Schulung     | Teamleitung und Datenschutzverantwortliche   | Aktive Mitgliedschaft, überprüfte Schulungsfassung und Laufzeit, Schweizer Versand- und Medienkette; öffentliche Anzeige und Verkauf bleiben ausgeschaltet                |

Für jedes eingesetzte System die Speicher-, Verarbeitung-, Sicherungs-, Support- und Protokollierungsorte mit Vertragsbelegen festhalten. Der simulierte Checkout und die lokale Auslieferung liefern technische Testergebnisse. Eine Freigabe für Produktion erfordert die konkreten Anbieternachweise. Beim Austritt eines Mitarbeitenden prüfen, dass eine bereits offene Spitex-Sitzung keinen persönlichen Zugriff mehr erhält.

## Synthetische Abnahme wiederholen

Voraussetzungen sind die lokale CLinks-Testdatenbank mit Eigentümerrechten, Node/pnpm des Repositories, Playwright-Chromium, FFmpeg mit libx264 oder libopenh264 sowie PostgreSQL-Werkzeuge in der Serverversion. Der Test erstellt eine Wegwerf-Datenbank mit zwei Mandanten, private Testmails und eine simulierte CHF-Zahlungsreferenz. Er verwendet die Ports 5598 und 5599 auf Loopback. Im separaten Checkout ausführen:

```sh
VITE_API_URL=http://127.0.0.1:5599 pnpm --filter @clinks/web build
MEDIA_PILOT_PG_CONTAINER=clinks-dev-postgres-1 VIDEO_ENCODER=libopenh264 pnpm --filter @clinks/media-pilot acceptance
```

Mit lokal installierten PostgreSQL-Werkzeugen entfällt `MEDIA_PILOT_PG_CONTAINER`. `TEST_DATABASE_OWNER_URL` kann eine andere lokale Testinstanz bezeichnen. `MEDIA_PILOT_OUTPUT` wählt ein separates Verzeichnis für Ergebnis-JSON und Bilder.

Der Browserpilot prüft zwei unabhängige Sitzungen, Gastwiedergabe, persönliche Physio-Einladung, Mitgliedschaft für die Teamschulung, eine zeitlich begrenzte Zuweisung, simulierten Doppelklick beim Kauf, Tastaturwechsel im Player, Wiederaufnahme nach Neuladen, Netzverlust und Wiederverbindung, lange Titel sowie Abmeldung am geteilten Gerät. Für Spitex erzwingt er HLS.js/MediaSource und kontrolliert die tatsächliche Medienquelle. Physio läuft zusätzlich im Hoch- und Querformat. Bei 320 und 390 Pixeln prüft der Browser alle Karteninhalte einschliesslich des langen Fortsetzen-Buttons vor der Wiedergabe. Der Restore vergleicht Fassungen, Reihenfolge, Zuweisung, Rechte, Ablaufzeit, Bestell-/Zahlungszuordnung, Zustellstatus und Buchungstypen mit der Quelle. Der öffentliche Buchungseinstieg muss weiter antworten.

### Messwerte vom 2. Dezember 2026

Chromium 159, lokaler HLS-Ursprung und API, 5 Mbit/s im Download, 40 ms simulierte Latenz. Beginn und Clipwechsel werden bis zum ersten dargestellten Videobild gemessen. Wartezeit erfasst die Summe von `waiting` bis zum nächsten `playing` nach dem ersten Start. Die vier Stichproben sind einzelne Abläufe. Der getrennte Belastungstest und das reale Endgerät ergänzen diese Messung.

| Fachbereich und Viewport | Cache |   Start | Clipwechsel | Wartezeit | Zugriffe auf den HLS-Ursprung |
| ------------------------ | ----- | ------: | ----------: | --------: | ----------------------------: |
| Physio, 390 × 844        | kalt  | 1836 ms |     1489 ms |     32 ms |                             3 |
| Physio, 390 × 844        | warm  | 1184 ms |     1188 ms |     52 ms |                             0 |
| Spitex, 1440 × 900       | kalt  | 1361 ms |     1130 ms |     24 ms |                             3 |
| Spitex, 1440 × 900       | warm  | 1098 ms |     1053 ms |     14 ms |                             0 |

Archivvergleich im selben Durchlauf: 4 veröffentlichte Fassungen, 2 Playlists mit 4 Positionen, 2 Pläne, 3 Rechte, 1 Bestellung, 1 Zahlung, 6 gekennzeichnete Medienmails, 4 Buchungstypen und 1 Buchungskonfiguration wiesen vor und nach `pg_restore` identische Prüfsummen auf. Eine ergänzende PostgreSQL-Integrationsrunde für Online-Buchung, Katalog, Zahlungen, Rechte, Pläne und Playback bestand mit 18 Tests in sechs Dateien. Die Ausgabe unter `apps/web/test-results/media-acceptance` enthält die einzelnen Messwerte und neun Screenshots. Bei einem neuen Lauf den verwendeten Commit und die Browser-Version zusammen mit dem Bericht festhalten.

In einem separaten netzisolierten Playwright-Container lieferte WebKitGTK 26.5 bei einem Touch-Viewport von 1024 × 768 Pixeln beide mit dem CLinks-Encoder erzeugten HLS-Clips über HLS.js light/MediaSource aus. Clipwechsel Physio zu Spitex, Seek und manuell aktivierte sichtbare WebVTT-Untertitel bei 640 × 360 Pixeln wurden geprüft.

Ein Android-16-Emulator (API 36, x86_64, Chrome 133.0.6943.137) spielte beide Clips mit nativem HLS bei 640 × 360 Pixeln ab. Seek und sichtbare WebVTT-Untertitel wurden geprüft. Auf dem warmgestarteten Emulator mit Softwaregrafik betrug die Zeit bis zum ersten Fortschritt einmal 8,892 Sekunden für Physio und 5,988 Sekunden für Spitex. Die Werte bezeichnen den simulierten Android-Lauf und keine Gerätestatistik.

Beim Wechsel eines geteilten Chromium-Geräts meldete sich die erste Person bei noch aktiver eigenständiger Sitzung ab. Das zweite Konto erhielt dort in beiden Tabs einen leeren Plan. Die eigenständige Sitzung der ersten Person konnte ihren aktiven Plan weiterhin laden.

Die Abnahme auf einem physischen iPad mit Safari und einem Android-Gerät steht aus. Je Gerät Modell, OS und Browser aufnehmen. Unter WLAN und Mobilfunk beide Playlists öffnen, vorwärts schalten, unterbrechen und fortsetzen, drehen, Netz wechseln und abmelden. Auf dem geteilten Gerät einen zweiten Testnutzer anmelden. Im ersten noch offenen Tab, nach Zurücknavigation und nach Neuladen dürfen ihm die Inhalte der ersten Person nicht zur Verfügung stehen. Nur Testdaten und aggregierte Messwerte in den Bericht aufnehmen.

### Wiederherstellungsprobe auf debi am 2. Dezember 2026

Der Betrieb hat den Dump der beiden synthetischen Pilotmandanten und das dazugehörige Medienarchiv vom Entwicklungsrechner auf den Ziel-VPS übertragen. Als Ziel diente eine frische PostgreSQL-18.7-Instanz ohne Netzwerk, mit eigenem Datenverzeichnis und ohne Zugriff auf die laufenden Datenbanken. Der Restore verwendete eine Transaktion mit Abbruch bei Fehlern. Anschliessend lief `infra/production/verify-restored-database.sql` erfolgreich.

Der Vergleich mit `infra/production/media-restore-fingerprint.sql` ergab in allen elf Gruppen identische Zeilenzahlen und Prüfsummen. Darunter waren vier veröffentlichte Fassungen, zwei Playlists mit vier geordneten Einträgen, zwei Zuweisungen, drei Rechte mit ihren Laufzeiten sowie die Zuordnung einer Bestellung zu einer Zahlung. Auch die vier Buchungstypen und die Buchungseinstellungen stimmten überein. Für Original, Poster, Hauptmanifest, Variantenmanifest und Videosegment stimmten alle fünf vor der Übertragung gebildeten SHA-256-Prüfsummen nach dem Entpacken überein. Die temporäre Instanz und ihre Daten wurden nach der Prüfung entfernt.

Die Probe belegt die Wiederherstellung auf dem vorgesehenen VPS mit Testdaten. Vor dem Kundenbetrieb stehen die Wiederherstellung aus dem tatsächlich eingesetzten Backupdienst und dem privaten Medienbucket sowie die zugehörigen Standortbelege aus.

## Kontingente und Kosten

Das Uploadkontingent gilt pro Mandant über beide Fachbereiche. Für die private Überwachung `MEDIA_QUOTA_BYTES` auf das tatsächliche API-Kontingent setzen (Standard 5368709120 Bytes). `infra/production/monitor.sh` ruft damit `media-monitor.sh` auf. Der Rückgabewert ist 0 bei normalem Betrieb, 1 bei Warnung und 2 bei kritischem Füllstand oder überfälliger Verarbeitung. `MEDIA_WARN_PCT` und `MEDIA_CRITICAL_PCT` überschreiben 70 und 90 Prozent. Der Betriebsdienst hinterlegt die Prüffrequenz und den Empfänger im CH-Monitor. Die Rohdaten verlassen die Datenbank nicht. Ausgegeben werden pro Mandant die reservierten Originalbytes, der Füllstand, in 24 Stunden fehlgeschlagene Uploadjobs, überfällige Verarbeitung, markierte E-Mails der letzten 24 Stunden, fehlgeschlagene oder zurückgewiesene sowie unterdrückte Zustellungen und der Kontingentstatus. Füllstand und Rechnungsbetrag haben verschiedene Einheiten.

Die Buchhaltung importiert periodisch die bisher angefallenen CHF-Kosten pro Mandant für Originale/Renditions, Auslieferung, Encoding und Backup. Die Zuordnung erfolgt über mandantengetrennte Objektpräfixe, aggregierte Liefermengen und Verarbeitungsminuten mit dem vereinbarten Tarif. Gemeinsame Fixkosten erhalten einen dokumentierten Schlüssel. Alle Beträge in ganzen Rappen. Ein unbekannter Betrag bleibt zur Klärung offen. Das Werkzeug weist unvollständige Eingaben zurück. Beispiel für eine private Vorprüfung:

```sh
node infra/production/media-budget.mjs < /private/ch-betrieb/medienkosten-monat.json
```

```json
[
	{
		"tenantId": "00000000-0000-4000-8000-000000000001",
		"month": "2026-12",
		"budgetRappen": 10000,
		"costsRappen": { "storage": 2000, "delivery": 4200, "encoding": 700, "backup": 200 }
	}
]
```

Im Beispiel sind 71 CHF von 100 CHF verbraucht. Der Monitor meldet Warnstufe 1, ab 90 Prozent Stufe 2 und bei ungültigen Eingaben 3. Bei einer Warnung den Trend, auffällig häufig abgespielte öffentliche Vorschauen und Encoderfehler prüfen. Vor weiteren kostenpflichtigen Freigaben das Budget vom Mandanten bestätigen lassen. Keine Namen, Adressen, Videotitel, IP-Adressen, signierten URLs oder einzelnen Wiedergabeverläufe an die Metrikerfassung senden.

## Störungen und Rücknahme

| Ereignis                                               | Vorgehen                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verarbeitung oder Zustellung stockt                    | Betrieb prüft die aggregierten Fehler und den letzten erfolgreichen Lauf, Kapazität und Kontingent sowie den privaten Mailworker. Hängende Jobs über den vorhandenen Worker mit Lease erneut ausführen. Die Redaktion sieht den Status und kann eine berechtigte Person erneut benachrichtigen.                                                                                                                                                            |
| Zahlungsevent fehlt                                    | Betrieb prüft den Händler und den Abgleich im Zahlungsdienst. Der API-Scheduler fragt die Bestellung beim zugehörigen Händler erneut ab. Doppelte Webhooks oder ein erneuter Abgleich erzeugen keine zusätzliche Zahlung. Bei unklarer Zuordnung bleibt die Bestellung ausstehend. Siehe [Zahlungsbetrieb](media-payments.md).                                                                                                                             |
| Falsche Veröffentlichung oder zurückgezogene Anleitung | Redaktion sperrt die betroffene Fassung umgehend. Erreichbarkeit im anonymen und persönlichen Portal prüfen, betroffene Pläne und Angebote sichten. Eine korrigierte Fassung separat veröffentlichen und Pläne ausdrücklich anpassen. Bei rein geschäftlichem Verkaufsstopp nur Neuverkauf ausschalten.                                                                                                                                                    |
| Datenbank oder Medien verloren                         | Betrieb isoliert den betroffenen CH-Dienst und stellt in einer separaten CH-Umgebung Datenbankbackup und passende unveränderliche Objekte wieder her. Vor Verkehrsfreigabe Fassungsbezug, Playlistreihenfolge, gültige und widerrufene Rechte, Ablaufzeit, Zahlungsreferenz, Original, Renditions und öffentliche Buchung prüfen. Erst nach Vieraugenfreigabe umschalten. [Backup und Wiederherstellung](livegang.md) und [Medienworker](media-worker.md). |
| Anbieter- oder Standortnachweis fehlt                  | Den betroffenen Auslieferungs-, Versand- oder Verkaufsweg deaktiviert lassen. Bereits nutzbare Fachbereiche getrennt bewerten und den Entscheid im Freigabeprotokoll datieren.                                                                                                                                                                                                                                                                             |
