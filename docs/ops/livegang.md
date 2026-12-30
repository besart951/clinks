# Livegang – Schritt für Schritt

Der [Meilenstein Livegang](https://github.com/besart951/clinks/milestone/26) trennt den technischen Release von
der Freigabe für echte Daten und Zahlungen. Zuerst das Zielprofil in [#824](https://github.com/besart951/clinks/issues/824) festlegen.

- **Bestehendes Deployment auf debi.** Der Workflow Quality liefert erfolgreiche Änderungen an `main` nach
  `codelinks.clinks.ch` aus. Für dieses Profil gelten die [Betriebsanleitung](../../infra/production/debi/README.md)
  und die Hostnamen in `debi/hosts.sh`. Providerwerte werden über das geschützte Release-Environment bereitgestellt.
  Die lokalen Datenbanksicherungen decken die externe Objektablage nicht ab. Die Blöcke 1 bis 6 beschreiben eine
  Neuinstallation. Vorhandene Server, DNS-Einträge und Schlüssel unverändert lassen.
- **Neue Umgebung bei Infomaniak.** Die folgenden Schritte setzen eine eigene Infrastruktur voraus.
  Kosten und Standort vor der Bestellung bestätigen. Die [technischen Details](../../infra/production/README.md)
  beschreiben die benötigten Dienste und Zugriffsrechte.

Ab Block 6 die privaten Konfigurationsdateien zuerst mit `pnpm ops:check -- --config-dir "$CONFIG_DIR" --offline`
prüfen. Für die Online-Prüfung ohne Änderungen am Dokumentenspeicher `--offline` durch `--read-only` ersetzen.
Dabei werden unter anderem Datenbankrollen, Versionierung, CORS, Object Lock mit Standardaufbewahrung, SMTP-Anmeldung und Preise geprüft.
Der Check versendet keine Mail. Die ausdrücklich ausgelassene Schreibprobe ist separat nachzuholen.

Vor der technischen Freigabe den Check in der vorgesehenen Umgebung ohne beide Schalter ausführen.
Die vollständige Probe schreibt `_clinks/connection-check`, liest dessen Metadaten und setzt eine
Löschmarkierung. Die Version unterliegt der Aufbewahrung des Buckets.
Ein erfolgreicher Check ersetzt weder einen Zustelltest noch die Betreiberfreigabe.
Für die Freigabe von Zahlungen gilt Block 7.

## Übersicht

| #   | Block                              | Du brauchst                       | Ergebnis                                   |
| --- | ---------------------------------- | --------------------------------- | ------------------------------------------ |
| 1   | Konten und Entscheidungen          | Infomaniak-, Stripe-Konto, Domain | Projekt, Rechenzentrum, Aufbewahrungsfrist |
| 2   | Server und Netzwerk                | OpenTofu, SSH-Schlüssel           | Edge-Server mit öffentlicher IP            |
| 3   | Datenbank                          | Antwort des Infomaniak-Supports   | Postgres 18 mit logischer Replikation      |
| 4   | Dokumenten-Speicher                | Ceph-Zugang                       | Bucket mit Versionierung und Object Lock   |
| 5   | DNS und E-Mail                     | Domain-Verwaltung, Mail-Konto     | vier Hostnamen, Absenderadresse            |
| 6   | Konfiguration und Deployment       | dieses Repo auf dem Server        | laufende App unter https://                |
| 7   | Stripe                             | Stripe-Konto, Bankverbindung      | buchbare Abos in CHF                       |
| 8   | Backups, Wiederherstellung, Alarme | Swiss Backup                      | nächtliches Backup, getestete Rückspielung |
| 9   | Vor echten Patientendaten          | Verträge, Pentest                 | Pilot freigegeben                          |

## 1 · Konten und Entscheidungen

- [ ] **Infomaniak Public Cloud** bestellen (manager.infomaniak.com → Public Cloud → Projekt anlegen). Das Projekt
      liefert OpenStack-Zugangsdaten (`openrc`-Datei herunterladen).
- [ ] **Standort wählen** und die Region pro Dienst bestätigen. Für [Ceph Object Storage](https://docs.infomaniak.cloud/s3aas/)
      dokumentiert Infomaniak die Genfer Regionen `gva1` und `gva2`. Endpunkt und Region aus dem gewählten Projekt übernehmen.
- [ ] **Support-Anfrage zur verwalteten Datenbank** (Database Service) stellen – die Antwort entscheidet Block 3.
      Vorschlag:

      > Wir möchten den Database Service für PostgreSQL 18 nutzen und brauchen dafür: (1) `wal_level=logical`
      > und logische Replikationsslots für PowerSync, (2) ein Login mit `REPLICATION` und `BYPASSRLS` für die
      > Replikation, (3) Point-in-Time-Recovery mit mindestens 14 Tagen. Ist das möglich, und in welchem Tarif?

- [ ] **Aufbewahrung für Dokumente** vor der Einrichtung festlegen. Modus (`GOVERNANCE` oder `COMPLIANCE`),
      Dauer und Löschregeln mit den Verantwortlichen abstimmen. Bei `COMPLIANCE` können auch Administratoren
      die geschützte Version während der Frist nicht löschen. [Funktionsweise von Object Lock](https://docs.infomaniak.cloud/s3aas/object_lock/)
- [ ] **Domain**: vier Hostnamen unter derselben Domain vorsehen, z. B. `app.clinks.ch`, `api.clinks.ch`,
      `sync.clinks.ch`, `live.clinks.ch`.

## 2 · Server und Netzwerk

Auf deinem Rechner, im Ordner `infra/production/cloud`:

```sh
source ~/Downloads/PCP-XXXX-openrc.sh        # OpenStack-Zugang aus Block 1
tofu init
tofu plan -var external_network_id=… -var external_network_name=ext-floating1 \
  -var image_id=… -var flavor_id=… -var keypair=… -var admin_cidr="DEINE.IP/32"
tofu apply                                    # erst nach Kontrolle von Kosten und Region
```

- [ ] Image: aktuelles Ubuntu LTS; Flavor: für den Pilot 2 vCPU / 4 GB reichen.
- [ ] `admin_cidr` ist deine eigene IP: nur von dort ist SSH offen. Der Server ist sonst nur über 80/443 erreichbar.
- [ ] Notiere die Ausgabe `edge_address` (öffentliche IP) für Block 5.
- [ ] Auf dem Server Docker mit Compose installieren und das Repo auschecken.
- [ ] Node 26 und pnpm auf dem Server, für Migrationen und `ops:check` (die Datenbank ist nur im privaten Netz
      erreichbar):
      `curl -fsSL https://deb.nodesource.com/setup_26.x | sudo bash - && sudo apt install -y nodejs && sudo corepack enable && pnpm install --frozen-lockfile`

## 3 · Datenbank

**A) Infomaniak bestätigt logische Replikation:** Database Service im gleichen Projekt und privaten Netz anlegen,
PITR einschalten. **B) Sonst:** eine zweite Instanz im privaten Netz mit PostgreSQL 18, `wal_level=logical` und
WAL-Archivierung auf separaten Speicher (Vorgehen in `pitr-drill.sh`).

Dann mit dem Eigentümer-Login (Passwörter mit `openssl rand -base64 24` erzeugen):

```sql
CREATE ROLE clinks_app NOLOGIN;
CREATE ROLE clinks_api LOGIN PASSWORD '…' IN ROLE clinks_app;          -- die API, ohne Superuser/BYPASSRLS
CREATE ROLE clinks_sync NOLOGIN;
CREATE ROLE clinks_replication LOGIN REPLICATION BYPASSRLS PASSWORD '…' IN ROLE clinks_sync;
CREATE DATABASE powersync_storage;                                     -- Metadaten von PowerSync
CREATE ROLE powersync LOGIN PASSWORD '…';
ALTER DATABASE powersync_storage OWNER TO powersync;
```

Migrationen vom Server aus (Eigentümer-URL nur für diesen Befehl, nie in eine Datei):

```sh
DATABASE_OWNER_URL='postgres://OWNER:…@db.intern:5432/clinks?sslmode=verify-full' pnpm db:migrate
```

Die Migrationen pflegen die Leserechte der Rolle `clinks_sync`. Vor der Abnahme prüfen, dass das
Replikations-Login diese Rolle erbt und keinen Zugriff auf `auth` hat. Keine pauschalen Leserechte nachtragen.

- [ ] `ops:check` meldet unter «Datenbank» fünfmal ✓ (Login, Migrationen, Replikation, Publikation, Replikations-Login).

## 4 · Dokumenten-Speicher

Für einen neuen Infomaniak-Bucket Ceph Object Storage wählen. Beim älteren Swift-S3-Dienst fehlt
[laut Anbieter](https://docs.infomaniak.cloud/object_storage/comparison_table/) Object Lock.
Eine bestehende Installation behält ihren Endpunkt. Ein Wechsel erfordert eine eigene Migration mit Prüfung
der referenzierten Objektversionen. Das Ändern der Adresse kopiert keine Daten.

Im Projekt zwei getrennte [S3-Zugänge](https://docs.infomaniak.cloud/s3aas/) einrichten. Für die Einrichtung
die privaten Variablen `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`,
`WEB_ORIGIN`, `S3_LOCK_MODE` und `S3_RETENTION_DAYS` in einer geschützten Umgebung setzen. Endpunkt und Region
müssen zusammenpassen, zum Beispiel `https://s3.gva1.infomaniak.cloud` mit `gva1`.

Bei [Infomaniak Ceph](https://docs.infomaniak.cloud/s3aas/object_lock/) lässt sich Object Lock nach dem
Einschalten nicht mehr deaktivieren. Der folgende Befehl erstellt den Bucket bei Bedarf und ändert seine
Standardaufbewahrung und CORS-Regeln.
Er liest den gesetzten Modus und die Tageszahl zur Kontrolle zurück. Bei gesetztem `S3_NONCURRENT_DAYS`
ersetzt er auch die Lifecycle-Regeln. Vorher das Ziel und die genehmigten Werte prüfen.

```sh
node apps/api/src/init-bucket.ts
```

- [ ] Der zweite Zugang für `api.env` ist auf den Dokumenten-Bucket beschränkt. Für die Vorprüfung muss er die
      Versionierung, die CORS-Regeln und die Object-Lock-Konfiguration lesen können.
- [ ] `ops:check` bestätigt Versionierung, CORS und eine Standardaufbewahrung für neue Versionen. Ein aktiver
      Schalter allein reicht nicht. Die Regel braucht einen gültigen Modus und eine positive Dauer in Tagen oder
      Jahren. Die genehmigte Dauer, den Schutz älterer Versionen und die Löschregeln separat nachweisen.

Mandanten können später in den Einstellungen ihren eigenen Bucket verbinden (Infomaniak, Cloudflare R2, S3); dafür
ist nichts weiter einzurichten.

## 5 · DNS und E-Mail

- [ ] Vier A-Einträge auf `edge_address`: `app`, `api`, `sync`, `live`. Caddy holt die Zertifikate selbst, sobald
      DNS stimmt.
- [ ] Infomaniak-Mail: Adresse `no-reply@clinks.ch` anlegen. In `api.env` als
      `SMTP_URL=smtps://no-reply%40clinks.ch:PASSWORT@mail.infomaniak.com:465` (das `@` im Benutzernamen als `%40`).
      Wenn der Anbieter STARTTLS verlangt, `smtp://…:587?requireTLS=true` verwenden. Das gilt auch für
      das optionale Relay. Bei [Nodemailer](https://nodemailer.com/smtp) gibt das URL-Schema die direkte
      TLS-Verbindung vor. Ein angehängtes `secure=true` allein reicht bei `smtp://` nicht aus.
- [ ] SPF und DKIM für die Domain im Infomaniak-Manager aktivieren, damit Anmeldecodes nicht im Spam landen.
      Rechnungen gehen über dieselbe Adresse hinaus (Anzeigename = Arbeitsbereich, `Reply-To` = dessen Adresse);
      zusätzlich DMARC (`p=quarantine`) setzen, sonst sortieren Gmail und Outlook Rechnungsmails oft aus.
- [ ] Versanddienst (EU/CH, SMTP-Relay, eigene DKIM-Signatur erlaubt) wählen, Auftragsbearbeitungsvertrag
      abschliessen, `SMTP_RELAY_URL` setzen. TXT `_spf.clinks.ch` = `v=spf1 include:<SPF des Dienstes> ~all`
      anlegen: Kundendomains verweisen nur darauf, ein Anbieterwechsel braucht bei ihnen keine Änderung.
- [ ] Sammelpostfach für `in.clinks.ch`: MX auf den Mailanbieter, alle Adressen der Domain in ein Postfach
      (Catch-all), Zugang per IMAP in `INBOUND_IMAP_URL`. Prüfen, dass zugestellte Mails einen `Delivered-To`- oder
      `X-Original-To`-Header tragen (sonst erkennt CLinks BCC-Kopien nicht).
- [ ] `API_ORIGIN=https://api.clinks.ch` setzen: Mail-Apps rufen den Abmeldelink der Newsletter direkt dort auf
      (RFC 8058, «Abmelden» oben in Gmail und Apple Mail).
- [ ] `MAIL_WORKER=true` auf **genau einer** API-Instanz, auf allen weiteren `false`. Sie verschickt die Warteschlange,
      plant Kampagnen und Terminerinnerungen ein und holt das Sammelpostfach ab. `monitor.sh` meldet, wenn niemand
      versendet oder mehr als 1 % der Mails einer Stunde scheitern.
- [ ] `MAIL_RATE_PER_SECOND` (Standard 5) und `MAIL_DAILY_LIMIT` (Standard 500 persönliche Mails pro Arbeitsbereich
      und Tag) an die Limiten des Versanddienstes und der Pläne anpassen.
- [ ] Probe: eine eigene Testdomain in Einstellungen › E-Mail eintragen, die angezeigten Einträge setzen, «Prüfen»,
      eine Rechnung, eine Terminbestätigung und eine Kampagne an ein Gmail- und ein Outlook-Postfach schicken. In
      Gmail «Original anzeigen»: SPF, DKIM und DMARC «PASS», `List-Unsubscribe` vorhanden.

## 6 · Konfiguration und Deployment

Auf dem Server einen privaten Ordner ausserhalb des Repos anlegen, z. B. `/etc/clinks` (`chmod 700`), und die
Vorlagen kopieren:

```sh
cp infra/production/env/api.env.example       /etc/clinks/api.env
cp infra/production/env/collab.env.example    /etc/clinks/collab.env
cp infra/production/env/powersync.env.example /etc/clinks/powersync.env
pnpm --filter @clinks/api keys                # liefert SIGNING_KEY und STORAGE_SECRET_KEY
```

- [ ] Werte eintragen (jede Zeile ist in der Vorlage kommentiert), dann
      `pnpm ops:check -- --config-dir /etc/clinks --offline` bis alles unter «Konfiguration» ✓ ist.
- [ ] **`STORAGE_SECRET_KEY` und `SIGNING_KEY` zusätzlich sicher ablegen** (Passwortmanager). Ohne
      `STORAGE_SECRET_KEY` müssen Mandanten ihre Bucket-Schlüssel neu eingeben.

Starten:

```sh
export CONFIG_DIR=/etc/clinks RELEASE=2026-11-24 WEB_HOST=app.clinks.ch API_HOST=api.clinks.ch \
       SYNC_HOST=sync.clinks.ch COLLAB_HOST=live.clinks.ch
docker compose -f infra/production/compose.yml config -q
docker compose -f infra/production/compose.yml build
docker compose -f infra/production/compose.yml up -d
pnpm ops:check -- --config-dir /etc/clinks
```

- [ ] Unter «Öffentliche Adressen» antworten alle drei Ziele innerhalb von je zehn Sekunden direkt mit HTTP 200.
      Die API meldet `status=ok`, die JWKS-Liste enthält den aktuellen öffentlichen Schlüssel samt Kennung und die
      Web-App liefert HSTS und CSP. Eine Weiterleitung oder die HTML-Startseite anstelle der API gilt als Fehler.
- [ ] Im Browser `https://app.clinks.ch` öffnen, registrieren, Arbeitsbereich anlegen, einen Kontakt erfassen, auf
      einem zweiten Gerät anmelden: der Kontakt erscheint dort (= PowerSync läuft).

## 7 · Stripe

Die Abnahme für CLinks-Abos erfolgt in [#827](https://github.com/besart951/clinks/issues/827). Der Testbetrieb für Medienverkäufe bleibt getrennt.
Ohne aktiven Verkauf die drei Werte `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` und `STRIPE_PRICES` leer lassen.

1. **Sandbox vorbereiten.** Einen eingeschränkten Testschlüssel mit den benötigten Produkt- und Preisrechten
   über die private Umgebung bereitstellen. `node apps/api/src/billing-catalog.ts` legt nur in der Sandbox
   drei Produkte mit je zwei CHF-Sitzpreisen an. Die Ausgabe als einzeiliges JSON in `STRIPE_PRICES` übernehmen.
   Für die laufende API einen eigenen Schlüssel mit den für Kunden, Abos, Checkout, Portal und Preisprüfung
   erforderlichen [Berechtigungen](https://docs.stripe.com/keys) verwenden.
2. **Webhook und Portal einrichten.** Unter `https://api.clinks.ch/webhooks/stripe` oder dem entsprechenden
   Host der Testumgebung `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `customer.subscription.*`, `invoice.paid` und `invoice.payment_failed`
   zustellen. Das zu diesem Endpunkt gehörende Secret in `STRIPE_WEBHOOK_SECRET` hinterlegen.
   Kundenportal und freigegebene Zahlungsmittel im jeweiligen Stripe-Modus konfigurieren.
3. **Abläufe testen.** Mit Testdaten Abschluss, Verlängerung, Zahlungsausfall, Wiederaufnahme und Kündigung
   prüfen. Nach jeder Zustellung den Plan und die Module des richtigen Mandanten kontrollieren.
   Eine offene Bestellung zweimal anklicken und innerhalb der Plangrenze ein aktives Mitglied ergänzen.
   Beim nächsten Aufruf muss die alte Sitzung ablaufen und die neue Sitzanzahl stimmen.
   Monats- und Jahresabo genau an der angezeigten Grenze testen. Bei Überschreitung darf die API für
   diesen Plan keinen Checkout öffnen. Inaktive Mitglieder zählen nicht mit. Bereits ausgegebene Links
   separat prüfen. Bei einem laufenden Abo muss das Portal auch bei Überschreitung erreichbar bleiben.
   Änderungen der Sitze nach Vertragsabschluss vor der Rechnungsstellung separat abgleichen.
   Auch Rückerstattungen, Benachrichtigungen bei Streitfällen und die Bearbeitung im Team durchspielen.
4. **Live-Katalog separat anlegen.** Nach der Preisfreigabe im Live-Dashboard pro Plan ein aktives Produkt und
   zwei wiederkehrende CHF-Preise pro Sitz anlegen. Die Beträge müssen mit
   [priceFor](../../packages/domain/src/tenancy/plans.ts) übereinstimmen. Den Plan mit dem richtigen Produkt verbinden.
   Für `starter`, `team` und `business` jeweils `monthly` und `yearly` mit den sechs Live-Preis-IDs belegen.
   Das Sandbox-Skript lehnt Live-Schlüssel ab. Live-Webhook, Schlüssel, Portal und Zahlungsarten separat einrichten.
5. **Steuern und Zahlungsmittel freigeben.** Produktsteuerkategorie, Preisangabe inklusive oder exklusive Steuern
   und aktive Registrierung prüfen, bevor `STRIPE_TAX=true` gesetzt wird
   ([Stripe Tax](https://docs.stripe.com/billing/taxes/collect-taxes)).
   Für B2B-Abos [TWINT](https://docs.stripe.com/payments/twint) ausschliessen.

- [ ] Der Offline-Check erkennt den Live-Schlüssel und die vollständige Struktur. Der Online-Check bestätigt
      sechs aktive Preise und ihre Produkte. Dafür braucht er Lesezugriff auf Preise und Produkte.
- [ ] Die tatsächliche Zustellung signierter Ereignisse und das Portal im Zielprofil gesondert abnehmen.
      Die Preisprüfung kann weder Webhook-Zustellung noch die Steuerregistrierung bestätigen.

## 8 · Backups, Wiederherstellung, Alarme

Die externe Kopie und die Alarmkette in [#826](https://github.com/besart951/clinks/issues/826) nachweisen. In beiden Profilen die Objektversionen
separat von der Datenbank sichern, die Rollen dokumentieren und die benötigten Schlüssel getrennt verwahren.
Für debi gelten die dortigen Wartungstimer. Der folgende Ablauf beschreibt die separate Umgebung.

- [ ] **Swiss Backup** bestellen und ein restic-Repository einrichten; das restic-Passwort getrennt aufbewahren
      (ohne es ist das Backup wertlos).
- [ ] `backup.sh` nach der [Betriebsanleitung](../../infra/production/README.md#backup-restore-and-alerting) einrichten.
      Neben beiden Skripten muss `migration-list.sql` liegen. Vor der nächtlichen Sicherung die drei Konfigurationsdateien
      als reguläre Dateien bereitstellen. Nur einen erfolgreichen Lauf als Wiederherstellungspunkt verwenden.
- [ ] **Wöchentlich** Konfiguration, `clinks.dump` und `clinks.dump.migrations` aus demselben Snapshot
      zurückspielen. Konfiguration vergleichen und `restore-drill.sh` gegen einen separaten Test-Cluster
      laufen lassen. Einmal vor dem Pilot zusätzlich `pitr-drill.sh` mit dem echten Archiv: notiere, wie lange die
      Wiederherstellung dauert und wie viele Minuten Daten maximal verloren gehen.
- [ ] `monitor.sh` alle 5 Minuten aus dem privaten Netz ausführen. API und PowerSync müssen direkt mit
      HTTP 2xx antworten. Die Datei `BACKUP_STAMP` darf nur nach erfolgreicher Sicherung aktualisiert werden.
      Ein fehlender, zukünftiger oder mindestens 26 Stunden alter Zeitstempel löst einen Fehler aus.
- [ ] Den Exit-Status mit dem vereinbarten Alarmweg verbinden. Für eine Testmeldung eine separate,
      absichtlich veraltete Stempeldatei verwenden. Empfang und Entwarnung mit Zeit und zuständiger
      Rolle dokumentieren. Die produktive Stempeldatei unverändert lassen.

## 9 · Vor echten Patientendaten

Die Freigaben für Betrieb und Mail [#825](https://github.com/besart951/clinks/issues/825), Datenschutz und externe Prüfung [#828](https://github.com/besart951/clinks/issues/828) sowie den Pilot [#830](https://github.com/besart951/clinks/issues/830) dokumentieren.

- [ ] Auftragsverarbeitungsverträge mit Infomaniak und Stripe abschliessen; Verzeichnis der
      Bearbeitungstätigkeiten (revDSG) anlegen.
- [ ] Aufbewahrungsfristen pro Dokumenttyp festlegen und Object Lock danach ausrichten. Mail: Inhalte im Postausgang
      werden nach 90 Tagen gelöscht, der Versandnachweis nach zwei Jahren; Einwilligungen bleiben, solange der
      Kontakt besteht (Nachweispflicht).
- [ ] Einwilligungstexte der Newsletter-Formulare und die Texte der Terminmails rechtlich prüfen lassen.
- [ ] **Externer Penetrationstest** (siehe [security-review.md](../security-review.md) – die interne Prüfung ist
      gemacht).
- [ ] Pilot-Mandant mit echten Benutzern einrichten, Einladungen verschicken, eine Woche begleiten.
- [ ] Spitex: Mitarbeitenden die Rolle mit nur «eigene Einsätze» geben und eine Woche freigeben
      (siehe [spitex-freigabe.md](../product/spitex-freigabe.md)).
- [ ] `docs/plan.md` Phase 6 abhaken.

## Wenn etwas nicht geht

Für den laufenden Betrieb (fehlerhafte Migration, Ausfall, Schlüssel, Verdacht auf Zugriff) siehe
[betrieb.md](betrieb.md).

| Symptom                                       | Ursache meistens                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------- |
| Kein Zertifikat, Browser warnt                | DNS zeigt noch nicht auf den Server; Caddy-Log ansehen                 |
| Anmeldung geht, aber nichts synchronisiert    | `PS_JWKS_URI` falsch oder Replikation fehlt → `ops:check`              |
| Upload von Dokumenten schlägt fehl            | CORS des Buckets passt nicht zu `WEB_ORIGIN` → `init-bucket.ts` erneut |
| Keine Anmeldecodes per Mail                   | SMTP-Zugang oder SPF/DKIM → `ops:check` «E-Mail»                       |
| Nach Neustart melden Mandanten Speicherfehler | `STORAGE_SECRET_KEY` wurde geändert – alten Wert zurück                |
