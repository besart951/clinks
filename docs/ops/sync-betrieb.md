# Synchronisation auf debi betreiben

[Vorhaben #545](https://github.com/besart951/clinks/issues/545) · [Betriebsentscheid #555](https://github.com/besart951/clinks/issues/555) · 15. Dezember 2026

**Die automatischen Streams, die PostgreSQL-Einstellungen, TypeScript und die heutigen Limits bleiben bestehen.** Bei 100 verbundenen Sitzungen verfehlen beide Profile das Ziel, 95 % der Änderungen innerhalb einer Sekunde zuzustellen. Vor einer Ausweitung muss eine längere lokale Prüfung mit dem vorgesehenen Arbeitsmix zeigen, dass die Zustellung mithält. Wie viele gleichzeitige Sitzungen das Ziel zuverlässig erreichen, ist offen.

## Was bei gleicher Last schneller wurde

Der [lokale Rollenvergleich](../../tools/sync-load/README.md) lief auf `3372dc77` mit PostgreSQL 18.7 und PowerSync 1.29.1 in einem isolierten Docker-Netz. Zehn synthetische Mandanten mit je zehn Konten der Rolle `spitex.lead`. Je Profil nach dem Erstabgleich 480 Kontoabrufe und 120 einzelne Aufgabenänderungen in 60 Sekunden. Gemessen wurde ab Schreibstart bis zur ersten Zustellung je berechtigtem Gegenüber. CPU und RAM umfassen die vier Dienste während der Last.

| Protokollprofil                 | Sync p95 |  GET p95 | Schreiben p95 | Offen bei Lastende | Zugestellt nach 30 s Nachlauf | Ø CPU-Kerne | RAM-Spitze |
| ------------------------------- | -------: | -------: | ------------: | -----------------: | ----------------------------: | ----------: | ---------: |
| Bisher, 61 automatische Streams |  20,05 s | 123,0 ms |      224,9 ms |                298 |                 1’080 / 1’080 |       1,826 |  477,9 MiB |
| Versuch, 41 Rollenstreams       |  16,05 s |  36,8 ms |       53,4 ms |                192 |                 1’080 / 1’080 |       1,881 |  490,8 MiB |

Beide Fenster endeten ohne API-Fehler, Zeitüberschreitungen oder doppelte Zustellungen. Der Rückstand während der Last erklärt, warum eine schnelle Antwort beim Speichern noch keine aktuelle Ansicht auf dem zweiten Gerät garantiert. Die Rollenwahl reduzierte den Sync-p95 in diesem Paar um rund 20 %. Der Gesamtverbrauch ging dabei nicht zurück. Der Standard lief zuerst. Aufwärmeffekte und Streuung sind möglich. Im [früheren Paar](sync-bedarf.md#messung-mit-100-sitzungen) waren es 23,11 und 14,59 Sekunden. Die fünf Streams aus dem ersten Aufgabenversuch decken die benötigten Offline-Daten anderer Module nicht ab.

Zur Wiederholung `bash tools/sync-load/run.sh role` verwenden. Der erste Start scheiterte vor der Last mit HTTP 500 beim Öffnen der Streams. Für die Tabelle wurde der ganze Stack neu erstellt und nach dem letzten `docker compose up --wait` vor `measure.mjs` einmalig zehn Sekunden gewartet. Das ist eine dokumentierte Abweichung beim Start. Die Ursache des Fehlstarts ist offen. Nur vollständige Paare vergleichen.

**Warum TypeScript bleibt.** Die API benötigte im Mittel 0,082 bzw. 0,091 der erlaubten 1,25 Kerne. PostgreSQL und PowerSync zusammen beanspruchten jeweils rund 95 % der gesamten gemessenen CPU-Zeit. Im [SQL-Versuch](sync-postgres.md) senkte eine veränderte Abfrageplanung die PostgreSQL-Last um etwa 29 bis 32 %. PowerSync näherte sich dabei seinem Limit von einem Kern. Wie die geänderten Abfragepläne andere Abläufe beeinflussen, ist ungeklärt. Für einen Go- oder Rust-Versuch fehlt ein nachgewiesener CPU-Engpass in der API. Die nächste Messung sollte die Kosten der Parameterauflösung und der Verteilung je Änderung unter gemischten Rollen trennen.

## Betrieb und Spielraum für weitere Projekte

- **Ruhiger Betrieb.** Eine Stichprobe auf debi um 08:34 UTC ergab für PostgreSQL 75,82 MiB, API 114,8 MiB, PowerSync 93,27 MiB und Collab 42,33 MiB. Zusammen rund 326 MiB und 0,71 % eines CPU-Kerns. Alle vier Dienste waren gesund, ohne Neustart. Das ist keine Tagesmessung.
- **Lastspitze im lokalen Versuch.** [Drei gemischte Läufe](sync-kapazitaet.md) mit 100 Verbindungen und je 20 Neuverbindungen erreichten je 880 von 880 Endständen. Sync-p95 23,28–24,72 s, Aufholzeit 14,52–15,12 s, im Mittel 1,83–1,85 Kerne und maximal 504 MiB in den Lastfenstern. Bei 250 scheiterte der Aufbau nach 200 erfolgreichen Erstabgleichen mit HTTP 429. 250 unter Last und 500 blieben ungeprüft. Weder 200 offene Streams noch ein einminütiger Lauf belegen Dauerbetrieb mit genauso vielen aktiv arbeitenden Personen.
- **Gemeinsamer VPS.** Der Host meldete vier vCPU und 3’919 MiB RAM, davon zum Stichzeitpunkt 2’580 MiB verfügbar. Die [Datenbank](../../infra/production/debi/db.yml) und die [drei Anwendungsdienste](../../infra/production/debi/vps.yml) sind zusammen auf 3,65 Kerne und 1’408 MiB begrenzt. Bei gleichzeitiger Ausschöpfung blieben rechnerisch 0,35 Kerne und 2’511 MiB für **alle** übrigen Verbraucher einschliesslich Betriebssystem, Caddy, Sicherungen und bestehender Projekte. Diese Differenz ist keine Reservierung. Vor einem weiteren Projekt über repräsentative Arbeits- und Sicherungszeiten die gemeinsame Spitze und den Trend des verfügbaren Speichers prüfen. Builds auf zep belassen und keine zusätzlichen Dauerdienste starten.

## Wenn gespeicherte Änderungen fehlen

1. **Eingrenzen.** Zeitpunkt, Release, betroffene Rolle und Verbindung festhalten. Beim sendenden Gerät den Uploadstatus prüfen. Wartende Änderungen zuerst im ursprünglichen Mandanten online übertragen. Auf dem zweiten Gerät Berechtigung und abgeschlossenen Erstabgleich prüfen. Ein offline gebliebenes Gerät erfährt einen Rechteentzug erst nach der Wiederverbindung. Keine Personendaten, Tokens oder ganzen Protokolle ins Issue übernehmen.
2. **Basis prüfen.** Der [Check auf debi](../../infra/production/debi/check.sh) prüft etwa alle 15 Minuten die vier Container, API und Schlüssel, ausgelieferte Startdatei, bestehende Webrouten und das Vorhandensein einer weniger als 25 Stunden alten Sicherungsdatei. Die Prüfung belegt weder die Wiederherstellbarkeit noch die Zustellzeit. Auf debi mit den vorhandenen Betriebsrechten lesen.

```sh
sudo readlink /srv/clinks/current
systemctl is-active clinks-maintenance@check.timer
systemctl show -p Result -p ExecMainExitTimestamp clinks-maintenance@check.service
(
    set -- clinks-storage-postgres-1 clinks-live-api-1 clinks-live-powersync-1 clinks-live-collab-1
    sudo docker inspect -f '{{.Name}} {{.State.Health.Status}} {{.RestartCount}} {{.State.OOMKilled}}' "$@"
    sudo docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' "$@"
)
free -m
df -h /srv/clinks
```

3. **Engpass lokalisieren.** Über mehrere Zeitpunkte vergleichen. Bei PowerSync oder PostgreSQL entsprechen 100 % CPU in `docker stats` bereits dem jeweiligen Limit. Länger hohe CPU zusammen mit wachsender Wartezeit, schrumpfender freier Speicher, steigende Neustartzähler, OOM oder wiederholte 429/5xx beim Verbinden sind Warnzeichen. Keine weiteren Gruppen zuschalten. Eine Wiederverbindungswelle durch gleichzeitiges Neuladen aller Geräte vermeiden.
4. **Replikation prüfen.** Die folgende Abfrage liest nur Metadaten des CLinks-Clusters. Eine leere Ergebnismenge, ein inaktiver Slot, fehlende Bestätigung oder ein Abstand über 256 MiB verletzt die Prüfung aus [monitor.sh](../../infra/production/monitor.sh). Das ist eine separate Prüfung und kein Bestandteil des debi-Timers. Sinkendes `safe_wal_size` und `wal_status` beobachten. Bei `lost` ist der Slot unbrauchbar. Keine Slots von Hand löschen. Für die Wiederherstellung das [Betriebshandbuch](betrieb.md) heranziehen.

```sh
sudo docker exec clinks-storage-postgres-1 psql -X -U postgres -d clinks -c "
SELECT active, wal_status, safe_wal_size,
       pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn) AS lag_bytes,
       pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn) AS retained_bytes
FROM pg_replication_slots
WHERE slot_type = 'logical' AND database = current_database();"
```

5. **Ende zu Ende prüfen.** Die Slot-Werte messen den Weg aus PostgreSQL. Im lokalen Standardlauf war der Slot bei einer Stichprobe aktiv und nur 35’504 Byte im Rückstand. Bei Lastende fehlten dennoch 298 Zustellungen. Im isolierten Testmandanten einen eindeutigen Aufgabentitel speichern und bis zum Erscheinen beim zweiten berechtigten Konto messen. Wiederholte Änderungen derselben Zeile können zusammenfallen. Bei Verlust eines Endstands, Duplikaten, fremden Daten oder dauerhaftem Rückstand die Ausweitung stoppen. Bei unberechtigtem Zugriff den [Vorfallablauf](betrieb.md) anwenden.

## Rollenprofil zurücknehmen

Der [Produktionsbuild](../../infra/production/Dockerfile) aktiviert das Rollenprofil heute nicht. Eine bereits im Standard auftretende Verzögerung lässt sich daher durch Abschalten des Rollenprofils nicht beheben.

1. Bei einer späteren Umstellung vor dem Wechsel Release und Web-Prüfsumme sichern. Bei falschen Daten, blockiertem Offline-Upload oder schlechterer Zustellung nach der Umstellung die weitere Verteilung stoppen. Offene Schreibvorgänge im ursprünglichen Mandanten prüfen. Browserdaten und lokale Warteschlangen erhalten.
2. Lokal beide Webversionen nacheinander mit identischen API- und PowerSync-Adressen bauen. Die [Rollenwahl](sync-bedarf.md#rollenprofil-einschalten-und-zurücknehmen) erfolgt beim **Build**. Für die Rückkehr `VITE_SYNC_PROFILE=default` setzen oder die Variable weglassen. Automatische Streams und serverseitige Rechteprüfungen beibehalten. Eine Änderung der laufenden API-Umgebung hat darauf keinen Einfluss.
3. Auf debi nur bei bekannt kompatiblem Vorgänger mit geprüftem Standard-Build die [Anwendung zurückschalten](../../infra/production/debi/README.md#betrieb-und-rücknahme). Vorher `current`, `previous` und die zweite Zeile beider `version`-Dateien vergleichen. Bei identischer Web-Prüfsumme enthält der Vorgänger dieselbe Webversion. Für eine dauerhafte Korrektur die Änderung im Build über PR und grüne CI auf main zurücknehmen. Eine Rücksicherung der Datenbank ist für den Profilwechsel unnötig.
4. Nach dem Wechsel den aktiven Stand und die Dienstprüfungen kontrollieren. Nach erfolgreichem Upload alle Tabs des alten Builds schliessen und online neu öffnen. Auf beiden Bildschirmgrössen einen schon übertragenen Kontakt wiederfinden. Eine neue Offline-Änderung nach Wiederverbindung beim zweiten Gerät verifizieren. Zusätzlich Mandant A → B → A, Rechteentzug, Wiedererteilung und Abmeldung prüfen. Im Standardprofil kann die Anzeige der geänderten Berechtigung ein Neuladen erfordern.

### Lokale Probe mit der echten API

Nur in einem isolierten Entwicklungsstack mit Mailpit und Testdaten arbeiten. Die [lokalen Dienste](../../README.md#development) starten und die Adressen für API, PowerSync und Objektspeicher exportieren. Die folgenden Vorgaben gelten für die Standardports. Bei abweichenden Ports auch Browser-Ursprung und Mailpit anpassen. Den Stack zwischen den Builds weiterlaufen lassen.

```sh
set -e
export VITE_API_URL=http://localhost:8787 VITE_POWERSYNC_URL=http://localhost:8080
export VITE_CSP_CONNECT=http://localhost:9000
for profile in role default; do
    VITE_SYNC_PROFILE="$profile" pnpm --filter @clinks/web build
    PLAYWRIGHT_PREBUILT=1 VITE_SYNC_PROFILE="$profile" pnpm --filter @clinks/web test:e2e:remote \
        remote.spec.ts -g 'workspace transitions|syncs contacts between devices' --workers=1
done
```

Die [Mandantenwechsel](../../apps/web/test/e2e/remote-sync.ts) setzen 1440 × 900 und 390 × 844 mit Touch im Test. Für den [Kontaktablauf](../../apps/web/test/e2e/remote.spec.ts) zusätzlich eine mobile Playwright-Konfiguration verwenden. Für die manuelle Wechselprobe beide Build-Verzeichnisse separat aufbewahren und am selben lokalen Ursprung nacheinander ausliefern. Im ersten Build mit einem der Testkonten einen synchronisierten Kontakt öffnen. Nach dem Wechsel mit demselben Browserprofil erneut suchen. Bei der Streamanfrage nur die Auswahl prüfen, keine Header oder personenbezogenen Nutzdaten speichern.

### Ergebnis der Rücknahmeprobe

- **Automatisierte Abläufe.** Acht Playwright-Durchläufe in Chromium unter WSL bestanden mit der echten lokalen API. In beiden Profilen je ein Kontakt- und ein Wechseltest pro Breite. Ein offline erstellter Kontakt erschien auf dem zweiten Gerät. Die offline bearbeitete Aufgabe wurde genau einmal im ursprünglichen Mandanten bestätigt. Rechteentzug, erneute Freigabe, Abmeldung und erneute Anmeldung wurden mit gefüllten Mandanten geprüft. Der lokale Messproxy sah im Rollenprofil je nach Konto und Rechten 20, 35 oder 39 explizite Streams. Die getrennt gestarteten Standardtests verwendeten die automatische Auswahl.
- **Profilwechsel im selben Browser.** In Chrome 159 unter Windows mit 1440 × 900 und 390 × 844 mit Touch-Emulation wurde je ein bereits synchronisierter Kontakt «Otto Offline» gesucht und geöffnet. Nach dem Umschalten am selben Ursprung blieb die Kontaktakte in beiden Browserprofilen erreichbar. Kein horizontaler Seitenüberlauf. Das war eine Prüfung der Web-App mit synthetischen Konten, keine Abnahme auf physischen Mobilgeräten.
- **Übergang beachten.** Beim ersten Öffnen nach der Umstellung waren beide Versionen im Service-Worker-Cache sichtbar. Zwei Anfragen verwendeten bereits die Standardauswahl und enthielten zusätzlich die 39 expliziten Abos. Nach dem erneuten Verlassen und Öffnen war in beiden Profilen nur noch die neue Version im Cache. Alle vier beobachteten Streamanfragen verwendeten dann die Standardauswahl ohne explizite Abos. Deshalb die Rücknahme erst nach dem Versionswechsel und einer frischen Verbindung beurteilen. Bei weiterhin gemischten Anfragen offene Tabs und ausstehende Updates prüfen. Die Anzahl der Anfragen belegt keine doppelte Zustellung.
