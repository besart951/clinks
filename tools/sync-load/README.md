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
