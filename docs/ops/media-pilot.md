# Medienpilot für Physio und Spitex

## Betriebsentscheidung

Die erste Integration verwendet einen privaten, separat konfigurierten Schweizer Medienursprung mit eigenem Worker. Nur diese Komponenten erhalten Zugang zu Originaldateien. Eine Veröffentlichung referenziert die geprüfte Fassung. Ein Schweizer Auslieferungscache kann die Bytes einer Fassung teilen, nachdem die Anfrage auf Berechtigung geprüft wurde. In der Entwicklungsumgebung werden zwei generierte Clips verwendet. Produktivfreigabe und Schweizer Restore-Probe benötigen dokumentierte Standortnachweise.

Infomaniak VOD bleibt eine Option mit geringem Betriebsaufwand. Die VOD-Bedingungen 6.1 belegen Schweizer Speicherung und Hosting übermittelter Daten. Die Tokenfunktion ist für den eingebetteten Infomaniak-Player dokumentiert. Für den vorgesehenen tariflichen und technischen Pfad fehlen bisher Einzelnachweise und Gerätemessungen. [VOD-Bedingungen](https://welcome.infomaniak.com/api/components/cgu/latest?id=83&locale=en_GB) · [Token und Player](https://www.infomaniak.com/en/support/faq/1366/restrict-access-to-vod-videos-with-a-temporary-token)

| Datenfluss                                            | Beleg für den geplanten Produktivbetrieb                                                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Master, Upload und gespeicherte Fassungen             | Vertragsnachweis für den konkreten Tarif und die ausgewählte CH-Region hinterlegen.                                                                                      |
| Transcoding, temporäre Dateien, Untertitel und Poster | Standort des Workers, temporäre Volumes und Aufräumfristen verifizieren.                                                                                                 |
| Auslieferung und Cache                                | Schweizer Standorte aller speichernden Auslieferungsknoten nachweisen. Für die eigene Variante den privaten Ursprung und Cache in einer bestätigten CH-Region betreiben. |
| Protokolle, Messwerte und Fehlerberichte              | Standorte, Empfänger, Aufbewahrung und Unterauftragnehmer prüfen. Player-Telemetrie nur nach dieser Prüfung aktivieren.                                                  |
| Sicherungen und Wiederherstellung                     | Replikationsziele und Wiederherstellungsregion prüfen. Testwiederherstellung samt Fassungsliste dokumentieren.                                                           |

Die Standortvorgabe betrifft den Betrieb. Beim Zugang auf Reisen darf das Gerät im Ausland stehen.

## Kostenvergleich für den Pilot

Bei 300 gespeicherten und 12’000 abgespielten Minuten pro Monat ergeben sich mit durchschnittlich 1,5 Mbit/s rund 3,38 GB für eine Videofassung und 135 GB Wiedergabe. Zehn Prozent zusätzliches Vorladen erhöhen die Wiedergabe auf 148,5 GB. Bei 100 gleichzeitigen Sitzungen muss die Auslieferung rund 150 Mbit/s zuzüglich Protokollaufwand tragen.

| Variante                   | Beispiel für einen Monat mit 720 Stunden (Listenpreise vom 2. Dezember 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Infomaniak VOD Plus        | CHF 18 exkl. MWST für 1 TB gemeinsamen Speicher und Verbrauch. Die Beispielmenge inklusive Vorladen belegt rund 152 GB vor zusätzlichen Fassungen und Mastern. [VOD-Tarif](https://www.infomaniak.com/en/multimedia/vod-aod/prices) · [Verbrauchsberechnung](https://www.infomaniak.com/en/support/faq/2798/understanding-vodaod-usage)                                                                                                                                                                                                                                                                                 |
| Eigener Worker und Ceph-S3 | Der Speicherkalkulator nennt CHF 0.000016/GB/Stunde inkl. MWST. Bei konstant 3,375 GB für eine Fassung ergibt das rund CHF 0.04. Für den ausgehenden Objektspeicher-Verkehr sind 10 TB pro Organisation und Monat inklusive. Sind diese bereits verbraucht und liest der Cache die gesamten 148,5 GB am Ursprung, ergeben sich bei CHF 0.009729/GB rund CHF 1.44 zusätzlicher Traffic. Davon entfallen rund CHF 0.13 auf das Vorladen. [Objektspeicher-Tarif](https://www.infomaniak.com/en/hosting/public-cloud/object-storage) · [Organisationskontingent](https://www.infomaniak.com/en/hosting/public-cloud/prices) |

Für die Eigenbetriebsrechnung kommen Masterdateien, weitere Bitraten, alte Fassungen, Sicherungen, Worker-Laufzeit und die Auslieferung vom Cache an die Geräte hinzu. Cachetreffer verringern das aus dem Bucket gelesene Volumen. Für die Auswahl zählen die Gesamtkosten und die belegten Standorte aller eingesetzten Dienste.

Für einen neuen Medienbucket nennt Infomaniak die native S3-Plattform mit zwei Genfer Standorten, `gva1` und `gva2`. Das ältere S3-über-Swift-Angebot ist abgekündigt. Vor der Freischaltung die ausgewählte Projektregion, allfällige Replikationsziele und den privaten Zugriff am konkreten Bucket bestätigen. [Standort der Ceph-Endpunkte](https://docs.infomaniak.cloud/s3aas/) · [Swift-Betriebshinweis](https://docs.infomaniak.cloud/object_storage/s3/)

## Reproduzierbarer Browser-Versuch

Im installierten Monorepo benötigt der Versuch FFmpeg mit einem H.264-Encoder und das Chromium von Playwright (Paket `tools/media-pilot`). Der Test bindet ausschliesslich an Loopback, hält Originaldateien in einem temporären Verzeichnis und entfernt sie am Ende. Für OpenH264:

```sh
VIDEO_ENCODER=libopenh264 PILOT_RUNS=10 pnpm --filter @clinks/media-pilot measure
```

Pro Wiederholung spielt ein frischer Browserkontext je einen Physio- und Spitex-Clip nacheinander vollständig. Der erste Durchgang leert den simulierten Auslieferungscache. Der zweite behält ihn bei. Das Chromium-Netzprofil setzt 5 Mbit/s Downstream und 40 ms Latenz. Das erste präsentierte Bild wird per Video-Frame-Callback gemessen. Pufferpausen zählen ab dem ersten Bild. Manifest, Initialisierungsdatei, Mediensegment und Untertitel werden vor dem Cachezugriff auf Fachbereich und Ablauf geprüft. Ein frischer Zugriffsschlüssel wird anhand des bereits gecachten Segments und der Untertitel geprüft.

## Offene Geräte- und Anbieterabnahme

Auf einem physischen iPad mit Safari den bestätigten Anbieterplayer und zwei synthetische Clips öffnen. Je zehn kalte und warme Durchläufe durchführen. Jeweils erstes Bild, Zeit vom Ende des ersten Clips zum ersten Bild des nächsten und Sekunden mit Pufferpause erfassen. Dazu Gerät, OS, Netzprofil und Player-Version festhalten. Untertitel einblenden, mitten im Clip spulen und während der Wiedergabe den Zugriff erneuern. Zum Schluss ablaufen lassen und die tatsächliche Restspielzeit aus bereits gelieferten Daten erfassen. Zielwerte: p95 Start unter 3 s, Wechsel unter 2 s und Pufferpausen unter 1 % der Spielzeit. Das Chromium-Protokoll dient als lokale Vergleichsbasis.

## Gemessener Referenzlauf am 2. Dezember 2026

Fedora unter WSL auf dem Entwicklungslaptop, Chromium 159.0.8154.6, zwei sechs Sekunden lange synthetische Clips mit 640 × 360 Pixeln. Pro Cachezustand zehn Läufe mit frischem Browserkontext. Am vorgeschalteten Testcache wurden 242 Treffer gezählt.

| Auslieferungscache | Start p95 | Clipwechsel p95 | Pufferpausen |
| ------------------ | --------: | --------------: | -----------: |
| Kalt               |    404 ms |          211 ms |          0 % |
| Warm               |    440 ms |          250 ms |          0 % |

Das Messnetz liegt auf dem lokalen Rechner. Die Produktionskette mit CDN, mehreren Bitraten, echtem iPad und dem Anbieter-Player ist separat zu messen.

### Restspielzeit nach dem Widerruf

Im lokalen Spitex-Pilotlauf am 2. Dezember 2026 mit Chromium 159 waren beim Widerruf 4,0 Sekunden des synthetischen Clips bereits gepuffert. Der erste erneute Abruf des zuvor gecachten Segments lieferte nach 22 ms HTTP 403. Auch die Verlängerung des Wiedergaberechts wurde abgelehnt. Der Browser spielte noch die 4,0 Sekunden aus seinem Puffer ab. Nach 54,7 Sekunden war der Puffer leer und die Quelle vom Videoelement entfernt. Der Test misst die abgespielte Zeit und die Freigabe des Puffers getrennt. Für Safari auf dem iPad steht dieselbe Messung aus.
