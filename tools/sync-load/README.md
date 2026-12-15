# Lokaler Sync-Lasttest

Vom Repo-Stamm mit Node 26, installiertem Workspace (`pnpm install`), Bash, OpenSSL und lokalem Docker Compose unter Linux oder WSL ausführen. Der Test dauert mehrere Minuten. Währenddessen andere Lasttests und Builds pausieren. Für vergleichbare Ergebnisse denselben Rechner und einen sauberen Git-Stand verwenden.

```sh
bash tools/sync-load/run.sh > /tmp/clinks-sync.json
```

Der Test erzeugt einen zufälligen Compose-Projektnamen und verwendet nur den lokalen Docker-Socket. Alle Ziele im internen Netz sind fest vorgegeben. Kein Port wird veröffentlicht. Die Container lesen den Workspace schreibgeschützt. PostgreSQL erhält eine frische Datenbank mit den Entwicklungsrollen, eigenem Passwort und zufälligem Namen. Die API verwendet `clinks_api`. Nur der Testtreiber nutzt den Eigentümer für Migration, Testdaten und das Auslesen der Sitzungsdaten. Die Signaturschlüssel entstehen pro Lauf. Das Skript entfernt die eigenen Container, das Netz und die temporären Volumes beim Beenden und bei Strg+C.

## Messablauf

Die vier Dienste verwenden die CPU- und RAM-Limits aus `infra/production/debi`. Die Umgebung nutzt die lokalen PowerSync-Regeln und die PostgreSQL-Entwicklungsversion. Die Sitzungen sind synthetisch, ohne Login- oder Browserlast. Zehn Mandanten haben je zehn Administrationskonten und zwölf Aufgaben.

1. `control` misst die API ohne verbundene Sync-Clients.
2. `default` öffnet 100 PowerSync-Verbindungen mit Standardabos.
3. `five` öffnet 100 Verbindungen nur mit `system`, `directory`, `tasks`, `task_comments` und `notifications`. Das Profil dient dem Vergleich für Aufgaben. Es deckt weitere Module nur teilweise ab.

Für [#552](https://github.com/besart951/clinks/issues/552) stattdessen `bash tools/sync-load/run.sh role > /tmp/clinks-role.json` ausführen. Dieser Lauf legt für alle 100 Personen die gespeicherten Rechte der Produktvorlage `spitex.lead` an. Der Tarif ist Business mit allen Modulen. Dieselben Personen durchlaufen zuerst `default`, dann `role` mit der Offline-Auswahl des Web-Clients und dem Signal für Rechteänderungen. Das JSON enthält die Vorlage und die konkret angeforderten Namen. Der Test misst die Verteilung von Aufgaben unter dieser Rolle. Er misst weder die Wartezeit beim Öffnen der App noch die Verteilung aller anderen Datentypen.

Vor dem Lastfenster muss jede verbundene Sitzung ihre zwölf Aufgaben und einen vollständigen Checkpoint erhalten. Pro Profil folgen in 60 Sekunden 480 GET auf `/me` und 120 PATCH-Operationen über POST `/sync/write`. Jede Aufgabe ändert sich pro Profil einmal. Jeder Titel kennzeichnet genau eine Änderung. Jede der neun anderen Sitzungen des Mandanten zählt einmal je Änderung. Insgesamt ergeben sich 1080 erwartete Zustellungen je Sync-Profil.

## Ergebnisse

- `reads` und `writes` enthalten Zeiten erfolgreicher API-Aufrufe. `errors` und `timeouts` zählen API-Fehler und Zeitüberschreitungen nach zehn Sekunden getrennt.
- `sync` misst vom Start des Schreibaufrufs bis zum Eintreffen der Aufgabenzeile im Datenstrom. Median und p95 verwenden den nächsthöheren Rang der empfangenen Werte. Fehlende Messwerte stehen als `null` im JSON.
- `outstandingAtEnd` zählt offene Zustellungen am Ende der Last. `sync.outstanding` zählt sie nach 30 Sekunden Nachlauf. Auch fehlgeschlagene Schreibversuche bleiben im Soll. Rückstand allein belegt keinen Datenverlust.
- `resources` verwendet die Docker-Zähler während der Last, etwa einmal pro Sekunde. CPU-Kerne entsprechen der CPU-Zeit geteilt durch die Messdauer. RAM in MiB zieht inaktive Dateiseiten ab. Die Gesamtspitze ist das Maximum der zeitgleichen Summen. Der Lasttreiber und weitere Projekte bleiben ausserhalb der Messung.
- API-Fehler, Zeitüberschreitungen, Duplikate oder offene Zustellungen führen zu einem Fehlerstatus. Bei Verbindungsabbruch oder fehlendem Erstabgleich bricht der Lauf ab. Ausgaben zur Diagnose stehen auf stderr.

Die Standardprüfung führt nur die kurzen Tests aus. Separat mit `node --test tools/sync-load/test/*.test.mjs` starten.

## PostgreSQL im Rollenvergleich

Für [#553](https://github.com/besart951/clinks/issues/553) beide Läufe nacheinander auf demselben Rechner ausführen. Jeder erzeugt einen neuen isolierten Stack und misst zuerst `default`, danach `role`.

```sh
bash tools/sync-load/run.sh postgres > /tmp/clinks-postgres.json
bash tools/sync-load/run.sh postgres-index > /tmp/clinks-postgres-index.json
```

Beide Varianten laden `pg_stat_statements` mit Planungszeiten. Die Erweiterung liegt in der temporären Anwendungsdatenbank. Vor den Abos wartet der Treiber auf die erste automatische Analyse von `bucket_parameters`. Nach dem Erstabgleich lässt er 1,5 Sekunden für die Statistik verstreichen. Die Variante `postgres-index` deaktiviert Hash- und Merge-Joins für den Speicherlogin in der temporären Datenbank `powersync_storage`. Damit lässt sich untersuchen, wie sich der vorhandene Index auswirkt. Die Schalter betreffen auch andere Abfragen dieses Logins. **Nur zur Diagnose im Wegwerf-Stack verwenden.**

- `postgres.load` enthält Zählerdifferenzen während der Last, `postgres.total` ab demselben Start bis zum Ende des Nachlaufs. Die Fenster überlappen sich. `elapsedMs` misst die tatsächlichen Abstände zwischen den Abfragen.
- `lookup` fasst Abfragen des PowerSync-Speichers zusammen, deren SQL sowohl `bucket_parameters` als auch `jsonb_array_elements` enthält. Die Erkennung gilt für die getestete Image-Version. `storageOther` erfasst die restlichen Speicherabfragen ohne Statistikabfragen, `api` die SQL-Anweisungen von `clinks_api` in der Quelldatenbank. Planungs- und Ausführungszeiten sind Summen in ms. Im Bericht stehen weder Abfragetexte noch Parameter.
- Die Tabellenwerte stammen aus `pg_stat_user_tables`. `seq_tup_read` erfasst sequenziell gelesene Zeilen, `idx_tup_fetch` die über Indexzugriffe geholten Tabellenzeilen. `replication` zählt Transaktionen und Bytes der logischen Dekodierung des einen Slots sowie die WAL-Differenz des ganzen Clusters. WAL einzelner Abfragegruppen ist darin bereits enthalten.
- PostgreSQL aktualisiert einige Zähler verzögert. Für Schreibmengen und Kosten je zugestellter Änderung das Gesamtfenster verwenden. Ein Reset von `pg_stat_statements`, verdrängte Statements oder rückläufige Zähler machen den Vergleich ungültig.

[Messwerte und Grenzen des Vergleichs](../../docs/ops/sync-postgres.md)

## Kapazität bei gemischter Last

Für [#554](https://github.com/besart951/clinks/issues/554) je Versuch `bash tools/sync-load/run.sh capacity 100 fixed` ausführen. Erlaubt sind 100, 250 und 500 Verbindungen mit `fixed` oder `scaled`. [Vorgaben und Abbruchkriterien](../../docs/ops/sync-kapazitaet.md) vor einer Steigerung prüfen. Die folgende Reihenfolge beendet die Reihe beim ersten Fehler oder nicht tragfähigen Lauf. Eine vollständige Reihe kann länger als eine halbe Stunde dauern.

```sh
set -e
out=$(mktemp -d)
echo "$out"
for size in 100 250 500; do
    for rate in fixed scaled; do
        if [ "$size" = 100 ] && [ "$rate" = scaled ]; then continue; fi
        for attempt in 1 2 3; do
            bash tools/sync-load/run.sh capacity "$size" "$rate" > "$out/$size-$rate-$attempt.json"
        done
    done
done
```

- Im Modus `capacity` sind fünf Personen pro Mandant in der Leitung und fünf in der Planung. Nach einem einzelnen Testabgleich öffnet der Treiber zuerst acht, danach zwei Sitzungen je Mandant. Für Probe und Erstabgleich beider Gruppen zusammen gelten 90 Sekunden. Die zweite Gruppe wird während der Last neu verbunden. Die API-Aufrufe laufen weiter.
- Jede Änderung schreibt einen eindeutigen Wert in genau eine Aufgabenzeile, einen Termin oder die Notiz eines Kontakts. Pro Endstand und berechtigtem Gegenüber zählt die erste Zustellung. `sync.replays` benennt erneute Zustellungen beim Neuaufbau des Bestands, falls vorhanden. Eine weitere Wiederholung zählt als Duplikat. Das Profil erlaubt keine Aussage dazu, wie viele Zwischenstände bei raschen Änderungen derselben Zeile zusammengefasst werden.
- `initialMs` und `reconnectMs` reichen bis zum vollständigen Checkpoint der jeweils letzten Sitzung. `catchUpMs` ist bei offenen Endständen nach dem Nachlauf `null`. `stable` bewertet einen einzelnen Lauf nach den technischen Abbruchkriterien. Erst drei erfolgreiche Durchgänge belegen die Stufe unter diesen Bedingungen. Das Sync-Ziel von einer Sekunde separat prüfen. Bei Abbruch vor dem Messfenster fehlen Lastwerte, die Diagnose steht auf stderr.
