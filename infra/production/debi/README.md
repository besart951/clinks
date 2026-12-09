# Deployment auf debi

Auf `zep` starten die systemd-Benutzerdienste `clinks-ci@1.service` und `clinks-ci@2.service` isolierte KVM-Gäste. Jeder Gast registriert sich für genau einen GitHub-Job und erhält vier virtuelle CPUs und 6 GiB Arbeitsspeicher. Damit können zwei Prüfungen parallel laufen. Der Deploy-Job wartet auf die Quality-Prüfungen. Pull Requests laufen auf GitHub-gehosteten Runnern.

Beide Slots sind mit `systemctl --user enable --now clinks-ci@{1,2}.service` aktiviert. Linger für den Benutzer `besi` hält sie auch nach Abmeldung und Neustart verfügbar. Zur Kontrolle auf zep:

```sh
systemctl --user is-enabled clinks-ci@{1,2}.service
systemctl --user is-active clinks-ci@{1,2}.service
loginctl show-user besi -p Linger
gh api repos/besart951/clinks/actions/runners --jq '.runners[] | [.name,.status,.busy] | @tsv'
```

Der Nachweis für Parallelbetrieb sind überlappende Jobzeiten mit zwei verschiedenen Runnernamen. Der Speicherbedarf beider Gäste und der übrigen Dienste lässt sich mit `free -h` und `vmstat` beobachten. Für einen Rückgang auf einen Slot nach dem Ende laufender Jobs den zweiten Dienst mit `systemctl --user disable --now clinks-ci@2.service` deaktivieren.

Die Basisdomain für das Web-Build, die Dienste und Caddy steht in `infra/production/debi/hosts.sh`. Nach einer Änderung DNS und externe Freigaben (etwa S3-CORS) anpassen und neu deployen.

## Produktion aktivieren

1. Im DNS der Zone `clinks.ch` zeigen die A-Records `www`, `api`, `sync` und `collab` auf `83.228.246.96`. Eventuelle AAAA-Records müssen denselben Dienst über IPv6 erreichen.
2. Einen privaten, versionierten S3-Bucket mit Object Lock und CORS für `https://www.clinks.ch` bereitstellen. Die Vorgaben für Aufbewahrung, Backups und den optionalen Stripe-Katalog stehen im [Produktionshandbuch](../README.md).
3. Unter **Settings → Environments → production → Environment secrets** das Secret `CLINKS_PROVIDER_ENV` als mehrzeilige dotenv-Datei anlegen. Erforderliche Felder:

   ```dotenv
   S3_ENDPOINT=https://s3.example.com
   S3_BUCKET=clinks-documents
   S3_REGION=region
   AWS_ACCESS_KEY_ID=...
   AWS_SECRET_ACCESS_KEY=...
   SMTP_URL=smtps://user:password@mail.example.com:465
   MAIL_FROM=CLinks <no-reply@clinks.ch>
   ```

   Optional sind `SMTP_RELAY_URL`, `INBOUND_IMAP_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICES` und `STRIPE_TAX`. Geheimnisse mit Dollarzeichen in dotenv in einfache Anführungszeichen setzen. Sonderzeichen in SMTP-Benutzername und Passwort URL-kodieren.

4. Der nächste erfolgreiche Push auf `main` baut die beiden Images auf zep, überträgt sie per SSH und migriert die neue Datenbank. Ohne Provider-Secret überspringt der Job die Veröffentlichung. `DEPLOY_KEY` und `DEPLOY_KNOWN_HOSTS` sind im GitHub-Environment bereits eingerichtet.

## Betrieb

Die optionale GitHub-Variable `CLINKS_SUPPORT_EMAIL` im Environment `production` bestimmt die öffentliche Kontaktadresse unter «Hilfe». Sie wirkt ab dem nächsten Web-Build. Ohne Adresse verweist die Hilfe auf die Administration des Arbeitsbereichs.

Auf debi läuft PostgreSQL in `clinks-storage` mit einem eigenen Volume und internem Docker-Netz ohne veröffentlichten Port. Die lokalen Datenbankverbindungen laufen über dieses Netz. Unter `/srv/clinks/config` liegen auch der dauerhafte Signatur- und Verschlüsselungsschlüssel. Diese Dateien und die neue Datenbank gehören in die Produktionssicherung.

Der SSH-Schlüssel darf über `gate.sh` nur Provider-Konfiguration und Releases annehmen. `receive.sh` akzeptiert für ein Release nur den aktuellen Stand von `main`. Caddy veröffentlicht HTTP und HTTPS auf den Ports 80 und 443 und verwaltet die Zertifikate im persistenten Volume `clinks-live_caddy_data`. Der DNS-Eintrag für `clinks.ch` muss ebenfalls auf debi zeigen. Die Besmir-App benötigt im externen Docker-Netz `clinks-ingress` den Alias `besmir-app`. Der Deployment-Job prüft die öffentliche Startseite und die PlanerLink-Anmeldung. Der Zugangsmarker und die Planer-Downloads werden schreibgeschützt eingebunden. Bei Änderungen an `receive.sh` auch die installierte Version unter `/usr/local/sbin/clinks-receive` aktualisieren.

## Plattformzugriff und Teamverzeichnis

Eine reguläre Mitgliedschaft erscheint im Team des Mandanten. Bei einer betrieblich eingerichteten Mitgliedschaft für die Plattformverwaltung wird `memberships.platform_access` auf `true` gesetzt. Das eigene Team des Administrators verwendet eine reguläre Mitgliedschaft. Die API prüft die Lesbarkeit in PostgreSQL; PowerSync filtert sowohl die Teamzeilen als auch die zugehörigen Benutzerprofile. Die Berechtigungsprüfung beim Zugriff und das Auditprotokoll verwenden weiterhin die tatsächliche Benutzer-ID.

## PowerSync bei einem Release

Der Receiver berechnet aus der wirksamen Dienstkonfiguration und den Synchronisationsregeln eine gemeinsame Version. Zwei Releases mit identischen Dateien verwenden dieselben schreibgeschützten Bind-Mounts. Bei einer neuen Version wählt Compose den neuen Snapshot. Der abschliessende Healthcheck gilt für beide Fälle. Beim ersten Wechsel vom bisherigen Layout wird der PowerSync-Container einmal ersetzt.

## Gemeinsamer Einstieg

`clinks.ch` zeigt die statische Landingpage aus dem separaten CodeLinks-Deployment.
`www.clinks.ch` liefert dieselben öffentlichen Seiten direkt aus. `clinks.ch`
ist die kanonische öffentliche Adresse. «CLinks öffnen» startet die CLinks-App
unter `https://www.clinks.ch/workspace#/`. Frühere `/#/…`-Links und ältere
installierte Apps werden auf der Startseite von `www` zum Workspace
weitergeleitet. `codelinks.clinks.ch` öffnet das zentrale CodeLinks-Portal
unter `/app/`. Alle drei A-Einträge zeigen auf debi.

Caddy erreicht über `clinks-ingress` den Dienst `codelinks-public-web`.
Port 8080 liefert die öffentliche Landingpage, Port 8081 führt zum Portal.
Vor der Caddy-Umstellung zuerst den CodeLinks-Landingpage-Build mit
`/_landing/` ausliefern. Der Receiver vergleicht danach die öffentlichen
Startseiten und prüft die Workspace-Oberfläche unter `/workspace` separat.
Die CodeLinks-API und PostgreSQL laufen im eigenen Compose-Netz. Das
CodeLinks-Repository verwaltet die Dienste und den Landingpage-Build unter
`infra/debi/`.

## Reguläre Zwei-Faktor-Anmeldung pausieren

Die API liest `AUTH_REGULAR_LOGIN_MFA_PAUSED` aus der Betreiberkonfiguration (`/srv/clinks/config/api.base`)
beim Start. Standard ist `false`. Mit `true` können reguläre Benutzer nach
geprüftem Passwort eine Sitzung eröffnen. Konten mit Plattformzugang behalten
die Anmeldeprüfung. Einmalcodes für E-Mail-Verifikation und die Bestätigung
beim Entfernen eines Authenticators gelten weiterhin. Für die Wiederaufnahme
den Wert auf `false` setzen und die API neu erstellen. Bereits ausgestellte
Sitzungen behalten ihre normale Laufzeit.
