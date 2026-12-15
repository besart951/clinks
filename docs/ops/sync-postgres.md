# PostgreSQL beim Abgleich von Aufgaben

[Massnahme #553](https://github.com/besart951/clinks/issues/553) · [Vorhaben #545](https://github.com/besart951/clinks/issues/545) · 15. Dezember 2026

## Ergebnis

**Der Indexversuch senkt die PostgreSQL-Last, das Ziel von einer Sekunde für 95 % der Zustellungen bleibt ausser Reichweite.** Im Standardprofil sank die mittlere PostgreSQL-Last von 0,845 auf 0,603 Kerne (−29 %), mit Rollenabos von 0,841 auf 0,573 (−32 %). Die SQL-Zeit für die Parameterauflösung pro zugestellter Änderung fiel in beiden Profilen um rund 80 %. PowerSync belegte dabei nahezu seinen ganzen CPU-Kern.

**Entscheid für debi** — Die Planereinstellungen bleiben unverändert. Der Versuch schränkt alle Abfragen des Speicherlogins ein. Das Aufgabenprofil belegt keinen sicheren Vorteil für grosse Parameterlisten, Erstsynchronisation oder andere Module. Es gibt keine Änderung an Migrationen, internem PowerSync-Schema, Berechtigungen oder Produktionslimits.

## Versuchsaufbau

Der [Lasttest](../../tools/sync-load/README.md#postgresql-im-rollenvergleich) lief lokal in WSL mit Stand `6e2f57b0`, PostgreSQL 18.7 und PowerSync 1.29.1. Je Plan ein frischer Stack mit identischen Limits. Zuerst die 61 automatischen Streams, dann die 41 expliziten Streams für `spitex.lead` mit dem Signal für Rechteänderungen aus [#552](sync-bedarf.md). In beiden Profilen hatten dieselben 100 synthetischen Sitzungen dieselbe Rolle in zehn Mandanten mit je zehn Personen. Verglichen wird jeweils dasselbe Profil zwischen den Stacks. Der Profilvergleich innerhalb eines Stacks enthält Aufwärmeffekte.

Pro Fenster nach bestätigtem Erstabgleich 480 GET auf `/me` und 120 einzelne Aufgabenänderungen über `/sync/write` in 60 Sekunden. Neun andere Sitzungen pro Mandant müssen jede Änderung sehen. Die Sync-Zeit beginnt mit dem Schreibaufruf. Je Fenster kamen alle 1’080 Zustellungen nach spätestens 30 Sekunden Nachlauf genau einmal an. Alle 600 API-Aufrufe waren erfolgreich.

| Profil / Plan     | GET p95 (ms) | Schreiben p95 (ms) | Sync p50 (s) | Sync p95 (s) | Offen nach 60 s |
| ----------------- | -----------: | -----------------: | -----------: | -----------: | --------------: |
| Standard / normal |        136.3 |              147.6 |        18.13 |        23.54 |             391 |
| Standard / Index  |         16.5 |               31.8 |        15.89 |        19.89 |             248 |
| Rolle / normal    |         58.9 |              147.4 |        13.68 |        17.04 |             266 |
| Rolle / Index     |         12.2 |               21.1 |         12.9 |        15.91 |             235 |

## Wo PostgreSQL Zeit benötigt

Die Abfragen zur Parameterauflösung in `bucket_parameters` dominieren. Die ersten vier Zahlen je Zeile beziehen sich auf diese Abfragegruppe. Die beiden letzten Spalten summieren jeweils Planung und Ausführung der übrigen Speicherabfragen beziehungsweise der API. Für alle Spalten gilt das Gesamtfenster von 90 Sekunden einschliesslich Nachlauf.

| Profil / Plan     | Abfragen | Planung (s) | Ausführung (s) | ms je Zustellung | Übriger Speicher (s) | API-SQL (s) |
| ----------------- | -------: | ----------: | -------------: | ---------------: | -------------------: | ----------: |
| Standard / normal |   99’875 |       44.18 |          46.95 |            84.39 |                 2.08 |        1.47 |
| Standard / Index  |  112’500 |       16.78 |           2.25 |            17.62 |                  1.0 |        0.88 |
| Rolle / normal    |   86’900 |       37.77 |          45.61 |             77.2 |                 1.83 |        1.32 |
| Rolle / Index     |  102’700 |       14.37 |           2.27 |            15.41 |                  1.1 |         0.8 |

Die Zeiten aus [pg_stat_statements](https://www.postgresql.org/docs/18/pgstatstatements.html) addieren sich über Verbindungen. Sie können parallel verstreichen und Wartezeit enthalten. Die Kosten je Zustellung sind die Summe aus Planung und Ausführung geteilt durch 1’080. Die tatsächlich gemessene CPU steht separat unten. Die Erfassung der Planungszeit verursacht selbst Aufwand und war in beiden Varianten aktiv.

## Gelesene Zeilen und Pläne

| Profil / Plan     | Seq 60 |  Zeilen 60 | Index 60 | Geholt 60 | Seq 90 |  Zeilen 90 | Index 90 | Geholt 90 |
| ----------------- | -----: | ---------: | -------: | --------: | -----: | ---------: | -------: | --------: |
| Standard / normal | 74’051 | 62’063’000 |   74’051 |    74’051 | 99’944 | 83’979’980 |   99’944 |    99’944 |
| Standard / Index  |      0 |          0 |  164’688 |   133’728 |      0 |          0 |  207’358 |   168’108 |
| Rolle / normal    | 70’346 | 70’346’000 |   70’346 |    70’346 | 87’130 | 87’130’000 |   87’130 |    87’130 |
| Rolle / Index     |      0 |          0 |  169’634 |   150’050 |      0 |          0 |  205’554 |   182’128 |

`Seq` und `Index` zählen Zugriffe auf `bucket_parameters`. `Zeilen` zählt sequenziell gelesene Tupel, `Geholt` die per Index geholten Tabellenzeilen. Die 60- und 90-Sekunden-Fenster haben denselben Start. Die [Tabellenstatistik](https://www.postgresql.org/docs/18/monitoring-stats.html) kann zeitversetzt eintreffen. Ein Scan entspricht nicht zwingend einer vollständigen Tabelle oder einer einzelnen SQL-Anweisung.

Die Abfrageform wurde im synthetischen Pilot mit `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)` nachgestellt. Ein Parameterwert aus der aktuellen Gruppe ging als JSON-Array an die Suche nach Gruppe und Schlüssel mit Obergrenze für die ID. PostgreSQL schätzte 100 Elemente für `jsonb_array_elements`, tatsächlich war es eines. Bei 1’000 Parameterzeilen ergaben sich folgende Pläne.

| Einstellung im Pilot                | Beobachtung                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| Vorgaben                            | Hash Join mit sequenziellem Lesen aller 1’000 Zeilen                                |
| `random_page_cost = 1.1`            | Weiterhin Hash Join mit demselben Scan                                              |
| `enable_hashjoin = off`             | Merge Join mit Sortierung und sequenziellem Lesen                                   |
| Zusätzlich `enable_mergejoin = off` | Nested Loop über den vorhandenen `bucket_parameters_lookup_index` mit einem Treffer |

Dieser Einzelplan erklärt die Hypothese. Die Messfenster prüfen ihre Wirkung unter realen Stream-Anfragen. Der Name «Index» bezeichnet die letzte Einstellung im Test. PostgreSQL kann weiterhin andere Pläne wählen.

Die [Sync-Regeln](../../infra/powersync/sync-config.yaml) prüfen Mandant und Benutzer aus dem Token sowie die Leserechte aus der replizierten [Projektion `sync_access`](../../packages/db/migrations/0009_sync_access.sql). Im Pilot fand eine entsprechende lokale Abfrage als `clinks_api` unter RLS bei 100 Einträgen genau eine Zeile mit drei Puffertreffern in 0,032 ms Ausführungszeit. Das war eine Kontrollabfrage. Die Aufgabenlast selbst verursachte in allen vier Fenstern null Scans und null Änderungen auf `sync_access`. Ein weiterer Index auf dieser Quelltabelle hätte den gemessenen Aufwand im Speicher nicht adressiert.

## Schreibaufwand und Replikation

| Profil / Plan     | Aufgaben geändert | Audit neu | Bucket neu | Current geändert | Slot-Tx | Slot-Bytes | WAL-Bytes |
| ----------------- | ----------------: | --------: | ---------: | ---------------: | ------: | ---------: | --------: |
| Standard / normal |               120 |       120 |        240 |              120 |     122 |     69’092 |   681’272 |
| Standard / Index  |               120 |       120 |        240 |              120 |     122 |     68’548 |   675’344 |
| Rolle / normal    |               120 |       120 |        240 |              120 |     122 |     69’212 |   639’576 |
| Rolle / Index     |               120 |       120 |        240 |              120 |     122 |     69’212 |   644’464 |

Werte einschliesslich Nachlauf. Je Profil wurden ausserdem 120 Zeilen in `current_data` eingefügt. `bucket_parameters` blieb unverändert. Der einzige logische Slot dekodierte ähnlich viele Bytes. Die Differenz im WAL des gesamten Clusters blieb innerhalb von 1 % je Profil. Sie enthält auch Hintergrundarbeit und sagt nichts über die übertragenen Netzwerkbytes aus. Die Parameterabfragen selbst erzeugten null WAL-Bytes. Im 60-Sekunden-Fenster waren zum Teil erst 118 von 120 Aufgabenänderungen in der Tabellenstatistik sichtbar.

## Ressourcen während der Last

Je Zelle mittlere CPU in Kernen · mittlerer RAM / Spitze in MiB. Die Gesamtspitze beruht auf zeitgleichen Messungen. Der Lasttreiber und der Nachlauf sind ausgeschlossen.

| Profil / Plan     |          PostgreSQL |           PowerSync |                 API |            Collab |              Gesamt |
| ----------------- | ------------------: | ------------------: | ------------------: | ----------------: | ------------------: |
| Standard / normal | 0.845 · 110.3/113.7 | 0.930 · 207.1/225.4 | 0.086 · 112.0/115.9 | 0.000 · 39.1/39.3 | 1.861 · 468.5/490.7 |
| Standard / Index  | 0.603 · 107.3/111.5 | 0.998 · 209.8/226.6 | 0.079 · 112.1/115.7 | 0.000 · 39.0/39.3 | 1.681 · 468.2/484.1 |
| Rolle / normal    | 0.841 · 109.8/115.8 | 0.935 · 216.8/231.5 | 0.077 · 115.2/140.0 | 0.000 · 39.1/39.3 | 1.854 · 481.0/507.7 |
| Rolle / Index     | 0.573 · 107.6/112.8 | 1.001 · 222.0/237.6 | 0.064 · 115.4/116.2 | 0.000 · 39.0/39.0 | 1.639 · 484.0/497.8 |

## Wiederholung und Grenzen

Nach Umstellung des Messclients auf nacheinander ausgeführte Statistikabfragen je Verbindung (Stand `05f105b5`) ergab der erneute Indexversuch im Standardprofil 0.603 PostgreSQL-Kerne und 20.32 s Sync-p95, mit Rollenabos 0.571 PostgreSQL-Kerne und 15.31 s Sync-p95. Wieder kamen alle 2’160 Zustellungen über beide Profile vollständig und ohne Duplikate an.

Die Zahl der Parameterabfragen änderte sich trotz gleicher Nutzlast. Einzelne Checkpoints und deren zeitliche Verteilung waren nicht vorgegeben. Die Messung zeigt deshalb den Effekt der gesamten Variante auf diese Last. Sie isoliert weder den reinen Indexeffekt noch weist sie die Ursache der verbleibenden PowerSync-Zeit nach. Die Werte sind lokale Einzelmessungen und keine Kapazitätszusage. Für den [Vergleich mit gemischter Last](https://github.com/besart951/clinks/issues/554) gelten weiterhin die normalen Planereinstellungen.
