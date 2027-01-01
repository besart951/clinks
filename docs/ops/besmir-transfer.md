# Homecare24 aus Besmir übernehmen

Die Quelle ist der aktuelle fachliche Stand in `besmir.sync_records` auf debi. Der Import läuft vollständig auf dem VPS. Er verwendet Python 3, Docker und die PostgreSQL-Clients der vorhandenen Datenbankimages. Produktivdaten, Ausnahmen, Namensvorschläge und Einladungen gehören ausschliesslich in die geschützte Betriebsumgebung.

## Vorbereitung

- Die Dateien aus `scripts/besmir/` aus demselben Release in das nur für root zugängliche Verzeichnis `/srv/clinks/admin/homecare24-transfer/tools` kopieren. Im Elternverzeichnis steht in `tenant-id` die unabhängig verifizierte UUID des bestehenden Mandanten Homecare24. Quelldaten werden mit erzwungenem PostgreSQL-Lesemodus und einer konsistenten Transaktion gelesen.
- Die Prüfsumme eines Pakets umfasst alle von `transfer.py` verwendeten Module aus `TOOL_FILES`. Den verwendeten Werkzeugstand mit dem Lauf aufbewahren. Nach einem Versionswechsel ein neues Paket vorbereiten und erneut proben. Für die Rücknahme eines früheren Imports den zugehörigen Werkzeugstand verwenden.
- Das private Vorschauverzeichnis unter `/srv/clinks/admin/homecare24-preview` ist optional: Fehlt es bei einer
  Erstübernahme, arbeitet `transfer.py` mit leeren Legacy-Zuordnungen und einem leeren Manifest. Bestätigte
  Personalzuordnungen stehen in `staff.json`, nach Quellpersonal-ID indiziert mit `name`, `email` und `role`
  (`administrator`, `spitex.lead`, `spitex.planning` oder `spitex.care`). CLinks prüft die bestätigte E-Mail-Adresse
  und die aktive, reguläre Mitgliedschaft im Zielmandanten. Fehlende Anmeldungen bleiben als Aufgabe im Bericht.
- Für die vorgängige Datenbereinigung erzeugt `python3 audit_snapshot.py --from-date YYYY-MM-DD` rein lesend einen
  eingefrorenen Snapshot unter `/srv/clinks/admin/homecare24-transfer/snapshots/<datum>.json` (`0600`) sowie
  `cleanup-report.json`, `reviews.draft.json` und `staff.template.json` in `audit-<datum>/` (`0700`). Auf `stdout`
  erscheinen ausschliesslich aggregierte Zähler ohne Personendaten.
- `prepare` erzeugt jeweils ein neues privates Paket. Mit `--from-date YYYY-MM-DD` werden ältere Termine vor dem
  Stichtag sauber ausgeschlossen und als `excluded_before_from_date` bilanziert. `review.json` enthält die zu
  prüfenden Felder. Die Ausnahmeliste erfasst historische Auslassungen über Quell-ID, Datum und Grund. `manual-recheck.json` enthält erneut geprüfte ältere Feldentscheidungen. Neue Entscheidungen gehören ins private `reviews.json` mit Listen `clients`, `needs` und `appointments`. Jede Zeile trägt Quell-ID und `expected_hash` der geprüften Originaldaten. Bei einem manuellen Klientenbezug am Einsatz sind zusätzlich `client_id` und `client_hash` erforderlich. Ein korrekturbedürftiger Datensatz bleibt bei einer veränderten Quelle zur Prüfung offen.
- Pro Klient können Fachentscheidungen Vorname, Nachname, Anrede, strukturierte Adresse, Kontaktpunkte, Bezugspersonen und die allgemeine Notiz festlegen. Für eine bestätigte Bezugsperson werden Name, Beziehung und eigene Telefonnummer geführt. Eine geprüfte Tätigkeit wird am betreffenden Einsatz oder Bedarf hinterlegt. Für die Freigabe einer Bedarfsperiode müssen Start, Ende, Startzeit, Dauer und Wochentage vorliegen. Bedarfe ohne belegten Zeitraum bleiben private Entwürfe. Der fachliche Status eines kopierten Einsatzes ist geplant.

## Probelauf auf debi

Folgende Befehle als root im Werkzeugverzeichnis ausführen. Für einen neuen Stand einen neuen Laufnamen und den vereinbarten lokalen Stichtag setzen.

```sh
RUN="probe-$(date -u +%Y%m%dT%H%M%SZ)"
TAG=$(TZ=Europe/Zurich date +%F)
python3 transfer.py prepare --run "$RUN" --cutoff "$TAG"
bash rehearsal.sh start
python3 check_rehearsal.py
python3 transfer.py rehearse --run "$RUN"
python3 transfer.py undo-rehearsal --run "$RUN"
bash rehearsal.sh stop
```

Die isolierte Zielkopie läuft ohne Netzanschluss oder Maildienst in einem eigenen Container. Die Zielversion muss die Springer-Migration enthalten. `rehearse` führt den geprüften Teil des Pakets zweimal aus und vergleicht Zeilenfingerabdrücke. `undo-rehearsal` prüft zusätzlich die Wiederherstellung des ursprünglichen Bestands. Der tatsächliche Stand kann sich während einer Probe auf Besmir weiterentwickeln.

## Umschalten und Rücknahme

1. Die Leitung bestimmt den Stichtag und den Zeitpunkt, ab dem sie in CLinks weiterplant. Für die kurze Übernahme die Planung organisatorisch pausieren, auch auf Mobilgeräten mit ausstehenden Synchronisationen. Besmir erhält weder eine Sperre noch Konfigurationsänderungen. Berechtigungen, Einladungen und fachliche Entscheidungen vor dem Stichtag abschliessen.
2. Tagesaktuelles Paket vorbereiten, auf der Zielkopie proben und zurücknehmen. Die Bilanz muss alle aktiven Quelltermine erklären. Zukünftige Einsätze brauchen Klient und bestätigte Person oder eine explizite Reserve. Das Paket mit offenen Freigabehindernissen bleibt auf der Zielkopie.
3. `python3 transfer.py apply --run "$RUN" --confirm-tenant "$(cat ../tenant-id)"` legt zunächst ein privates, geprüftes Zielbackup an und prüft den Quellstand erneut vor dem Commit. Die Zieltransaktion ersetzt nur isolierte, im Vorschaumanifest nachgewiesene Altobjekte. Die fachlichen Zielzeilen erhalten stabile, registrierte UUIDv7. Ein belegter Alttermin kann dadurch nur einmal entstehen. Bestehende Fremdverweise, geänderte Rechte, veröffentlichte Termine oder ein abweichender Zielbestand brechen den Vorgang ab.
4. Tagesansicht, Reserve, Berechtigungen und Akten mit der Leitung prüfen. Ein Vergleich gleich nach dem Commit meldet nochmals erfolgte Quelländerungen; in diesem Fall die Änderungen vor dem Planungsstart abgleichen. Die Leitung gibt die Woche und zukünftige Planung gesondert frei.
5. Bei notwendiger Rücknahme ausschliesslich den betroffenen Import mit `python3 transfer.py rollback --run "$RUN" --confirm-tenant "$(cat ../tenant-id)"` rückgängig machen. Der Lauf prüft die Fingerabdrücke aller importierten Zeilen und ihre Abhängigkeiten. Sobald neue Fachdaten daran hängen, ist ein gezielter Abgleich nötig. Private Arbeitskopien und Prüfunterlagen nach Übergabe gemäss der vereinbarten Aufbewahrung im geschützten Betrieb bereinigen.
