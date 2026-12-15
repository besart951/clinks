# Kapazitätsprüfung für die Synchronisation

[Massnahme #554](https://github.com/besart951/clinks/issues/554) · [Vorhaben #545](https://github.com/besart951/clinks/issues/545)

**100 Protokollverbindungen sind die höchste dreimal vollständig geprüfte Stufe.** Das Ziel von einer Sekunde für 95 % der Zustellungen verfehlten alle drei Läufe deutlich. Erst 14,5 bis 15,1 Sekunden nach Ende der Last war der Rückstand abgebaut. Bei 250 Verbindungen verweigerte PowerSync bereits den vollständigen Verbindungsaufbau. Aus diesen Ergebnissen lässt sich keine Freigabe für 100 gleichzeitig aktiv arbeitende Personen ableiten.

## Vorab festgelegtes Verfahren

Basis `fc6e56b5`. Nur lokales Docker mit isoliertem Netz, synthetischen Daten und den [Limits des Lasttests](../../tools/sync-load/compose.yml). Node 26.14.0, PostgreSQL 18.7 mit 1 Kern und 512 MiB, PowerSync 1.29.1 mit 1 Kern und 384 MiB, API mit 1,25 Kernen und 384 MiB, Collab mit 0,4 Kernen und 128 MiB. Normale PostgreSQL-Planung und die produktiven 61 automatischen Streams. Keine höheren Limits oder externen Dienste.

1. Pro Versuch ein frischer Stack mit zehn Personen pro Mandant, je fünf mit `spitex.lead` und `spitex.planning`. Alle sehen Kontakte und Termine, nur die Leitung sieht Aufgaben. Vor der Last muss jede Sitzung alle erlaubten Testzeilen und einen vollständigen Checkpoint empfangen. Dafür gelten 90 Sekunden, danach fünf Sekunden Ruhezeit.
2. Für 100, 250, 500 Protokollverbindungen nacheinander prüfen. In 60 Sekunden konstant 480 GET auf `/me` und 120 einzelne PATCH über `/sync/write`. Im proportionalen Vergleich dieselbe Rate je 100 Konten, also 10, 25 und 50 API-Aufrufe pro Sekunde. Bei 100 sind beide Profile identisch. Je tragfähiger Kombination drei frische Durchgänge. Lasttreiber und Browser zählen nicht zu den Serverressourcen.
3. Aufgaben, Kontaktnotizen und Termine reihum ändern, je Zeile genau einmal. Jeder Marker bezeichnet einen Endstand. Damit kann kein späterer Schreibvorgang einen fehlenden Zwischenstand erklären. Vier andere berechtigte Personen pro Aufgabe und neun pro Kontakt oder Termin. Nach 30 Sekunden verbinden sich zwei Planungskonten pro Mandant gleichzeitig neu, ohne lokalen Datenbestand. Bereits gezählte Endstände bei erneuter Übertragung separat ausweisen. Der Zeitplan läuft während der Welle weiter.
4. CPU-Mittel und RAM-Spitze während der Last, p95 der erfolgreichen API-Aufrufe und der ersten Zustellung ab Schreibstart. Offene Endstände bei Lastende und nach weiteren 30 Sekunden. Aufholzeit vom Lastende bis zur letzten erwarteten Zustellung, bei Restbestand nur eine Untergrenze. Erstabgleich und Nachlauf getrennt von den 60 Sekunden Last bewerten.
5. Ein Abbruch der Verbindung ausserhalb der Welle, fremde Daten, Dienstneustart, fehlender Checkpoint, API-Fehler oder Timeout (10 Sekunden je Aufruf) verhindern die Freigabe. Keine weitere Steigerung bei offenen Endständen nach dem Nachlauf, unvollständiger Wiederverbindung oder API-p95 über einer Sekunde. Nach einer Überlast keine höheren Lasten testen. Das zusätzliche Qualitätsziel von einer Sekunde Sync-p95 aus #545 getrennt von der technischen Vollständigkeit bewerten. Ein kurzer, aufgeholter Rückstand belegt keine Dauerfestigkeit.
6. In einem zusätzlichen 100er-Durchgang zwei Playwright-Sitzungen am selben lokalen Stack prüfen. Desktop und Touch-Emulation melden sich mit synthetischen Konten an und öffnen gefüllte Ansichten. Wegen des zusätzlichen Verkehrs diesen Durchgang getrennt ausweisen.

### Anpassung beim Start

Zwei Vorversuche mit 100 Verbindungen erreichten jeweils 880 von 880 Endständen. Beim dritten Versuch antwortete PowerSync bereits beim Öffnen der Streams mit HTTP 500. Das Lastfenster begann nicht. Die Ursache lässt sich aus dem Status allein nicht bestimmen. Für die komplette neue Reihe gilt zusätzlich vorab eine Wartezeit von fünf Sekunden ab Treiberstart und ein einzelner vollständiger Testabgleich mit einem Leitungskonto. Diese Probe wird wieder geschlossen. Zusammen mit dem anschliessenden Erstabgleich aller Sitzungen gilt weiterhin eine gemeinsame Frist von 90 Sekunden. Keine automatischen Wiederholungen bei Fehlern.

## Messergebnisse vom 15. Dezember 2026

Die Vergleichsreihe lief unter WSL mit Docker Desktop auf Stand `64b4ea3a`. Die [Anleitung](../../tools/sync-load/README.md#kapazität-bei-gemischter-last) beschreibt die Wiederholung. 100 Verbindungen entsprechen zehn Mandanten. Pro Minute kamen je 40 Aufgaben-, Kontakt- und Terminänderungen hinzu. Das ergibt 40 × 4 + 80 × 9 = 880 erwartete Zustellungen je Lauf. Alle 20 neu verbundenen Sitzungen erreichten den Checkpoint. Kein Dienst startete während der Messfenster neu.

| Anzahl / Lauf | Start (s) | GET p95 (ms) | Schreiben p95 (ms) | Sync p95 (s) | Fehler / Timeouts | Welle bis Checkpoint (s) |
| ------------- | --------: | -----------: | -----------------: | -----------: | ----------------: | -----------------------: |
| 100 / 1       |     17.94 |        179.3 |              385.5 |        24.72 |             0 / 0 |                    13.16 |
| 100 / 2       |     17.34 |        115.1 |              225.6 |        23.28 |             0 / 0 |                    13.30 |
| 100 / 3       |     16.71 |        166.8 |              274.5 |        24.15 |             0 / 0 |                    12.84 |

| Anzahl / Lauf | Offen nach 60 s | Offen nach 90 s | Aufholen (s) | Zugestellt / Soll | Wiederholungen | Duplikate |
| ------------- | --------------: | --------------: | -----------: | ----------------: | -------------: | --------: |
| 100 / 1       |             191 |               0 |        14.52 |         880 / 880 |             16 |         0 |
| 100 / 2       |             201 |               0 |        15.12 |         880 / 880 |             20 |         0 |
| 100 / 3       |             193 |               0 |        14.64 |         880 / 880 |             20 |         0 |

Wiederholungen sind Endstände, die vor der Unterbrechung bereits eingetroffen waren und beim Neuaufbau erneut ankamen. Sie erhöhen weder den Zähler der ersten Zustellungen noch den Nenner für die Latenz. Der Test erkennt falsche Mandanten oder Aufgaben bei Konten ohne Planerrecht anhand der erwarteten Zeilen-IDs. Er prüft keine vollständige Kopie sämtlicher Fachmodule.

### Ressourcen je Dienst

Je Zelle mittlere CPU in Kernen / RAM-Spitze in MiB während der Last. Der Gesamtwert verwendet zeitgleiche Messungen. Collab blieb weitgehend untätig. Die Schreibvorgänge liefen über die API.

| Anzahl / Lauf |    PostgreSQL |     PowerSync |           API |       Collab |        Gesamt |
| ------------- | ------------: | ------------: | ------------: | -----------: | ------------: |
| 100 / 1       | 0.901 / 114.3 | 0.847 / 234.0 | 0.082 / 133.3 | 0.000 / 39.6 | 1.830 / 504.0 |
| 100 / 2       | 0.898 / 108.2 | 0.862 / 216.9 | 0.083 / 127.3 | 0.000 / 39.2 | 1.844 / 487.4 |
| 100 / 3       | 0.908 / 116.2 | 0.861 / 215.1 | 0.085 / 125.2 | 0.000 / 39.6 | 1.854 / 492.9 |

PostgreSQL und PowerSync zusammen verbrauchten in jedem Lauf rund 95 % der gemessenen CPU-Zeit. Die API selbst blieb unter 0,09 Kernen. Die Messungen zeigen hohen Aufwand beim Abgleich. Welchen Anteil einzelne Abfragen im gemischten Profil haben, lässt sich daraus nicht ableiten. Der [separate SQL-Versuch](sync-postgres.md) untersuchte nur Aufgaben.

### Grenzen der Steigerung

| Protokollverbindungen | Konstante Gesamtlast                                 | Proportionale Last                               |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------ |
| 100                   | 10 Aufrufe/s, dreimal vollständig                    | Ebenfalls 10 Aufrufe/s, identischer Test         |
| 250                   | Vor Beginn der 10 Aufrufe/s mit HTTP 429 abgebrochen | 25 Aufrufe/s wegen Verbindungsgrenze ausgelassen |
| 500                   | 10 Aufrufe/s ausgelassen                             | 50 Aufrufe/s ausgelassen                         |

Bei 250 waren 25 Mandanten mit je zehn Konten vorbereitet. Die erste Gruppe von 200 Sitzungen erreichte den Erstabgleich. Beim Öffnen der übrigen 50 brach der Treiber nach der ersten HTTP-429-Antwort auf `/sync/stream` ab. Für diese Stufe gibt es kein Lastfenster und folglich keine belastbaren CPU-, RAM-, Latenz-, Rückstands- oder Zustellwerte. Die 200 offenen Streams belegen nur einen erfolgreichen Start der ersten Gruppe.

Das lokal verwendete Image `journeyapps/powersync-service:1.29.1` (Image-ID beginnt mit `4c6c2c4312e7`) setzt in `packages/service-core/src/util/config/defaults.ts` die Vorgabe `DEFAULT_MAX_CONCURRENT_CONNECTIONS` auf 200. In `modules/module-core/src/CoreModule.ts` nutzt der HTTP-Stream diese Grenze pro API-Prozess ohne Warteschlange. Der Hook in `packages/service-core/src/routes/hooks.ts` antwortet bei voller Belegung mit 429. Die [lokale Konfiguration](../../infra/powersync/service.yaml) und die [Produktionskonfiguration](../../infra/production/powersync.yaml) überschreiben diese Vorgabe nicht. Die Beobachtung passt zu dieser Grenze. Sie sagt nichts über zusätzliche freie CPU oder vertretbare Latenz bei 200 aktiven Sitzungen aus.

## Playwright am belasteten Stack

Im zusätzlichen Durchgang liefen 100 Protokollverbindungen und zwei separate Chromium-Kontexte unter WSL. Über zwei vorübergehende lokale TCP-Weiterleitungen erreichte der Web-Build die API und PowerSync im selben isolierten Docker-Netz. Zwei synthetische Leitungskonten aus verschiedenen Mandanten meldeten sich an. In beiden Ansichten wurde nach «Muster0» gesucht, der Treffer angeklickt und im Aufgabenboard des Kalenders ein gerade vom Lasttreiber geänderter Titel im Detaildialog geprüft.

| Ansicht             | Dashboard | Kontaktliste mit Treffer | Geprüfter Aufgabentitel | Detaildialog |
| ------------------- | --------: | -----------------------: | ----------------------- | -----------: |
| 1440 × 900          |    18,7 s |                   35,1 s | `capacity-0`            |       53,4 s |
| 390 × 844 mit Touch |    18,4 s |                   35,2 s | `capacity-21`           |       53,2 s |

Die Zeiten laufen ab Start des gemeinsamen Browserablaufs. Sie enthalten Navigation, Wartebedingungen, Screenshots und die lokale Weiterleitung. Sie messen keine einzelnen Klicklatenzen. Im Kontaktbereich und im Aufgabendialog gab es keinen horizontalen Seitenüberlauf. Die Konten hatten keine Vor- und Nachnamen, daher fehlten Initialen bei der Zuweisung. Das native Datumsfeld zeigte im Testbrowser ein US-Format. Die Prüfung deckt weder natives Windows noch echte Mobilgeräte ab.

Dieser Durchgang zählt separat. 880 von 880 erwarteten Zustellungen, 318 bei Lastende offen, nach 16,53 Sekunden aufgeholt. Sync-p95 27,71 s, GET-p95 152 ms, Schreiben-p95 423 ms. Zusammen 1,904 CPU-Kerne und 502,4 MiB Spitze für die vier Dienste. Die Browser blieben bei der Zählung der neun beziehungsweise vier erwarteten Empfänger pro Änderung ausserhalb des Lasttreibers.

Im Review wurde die Wiederholungszählung auf zuvor bestätigte Zustellungen derselben Sitzung eingegrenzt. Der Kontrolllauf auf `2cf445cd` mit 100 Protokollverbindungen und beiden Browsern erreichte wieder alle 880 Endstände. 31 Wiederholungen und keine weiteren Duplikate. Der Sync-p95 lag bei 27.75 s. Beide Kontexte öffneten die aktualisierten Aufgaben erneut innerhalb des Lastfensters.

Die Tests liefen ausschliesslich lokal. Keine Änderung an externen Diensten, Produktionslimits oder Parametern des Sync-Dienstes. Die Bewertung für den Betrieb folgt in [#555](https://github.com/besart951/clinks/issues/555).
