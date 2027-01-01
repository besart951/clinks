# CLinks auf debi

`codelinks.clinks.ch` liefert dieses Projekt aus. Die frühere CodeLinks-Plattform bleibt abgeschaltet.
Die Startseite und Besmir nutzen unverändert den bestehenden Caddy. Das zusätzliche Compose-Overlay
`caddy.yml` hängt nur dessen Container ins eigene CLinks-Netz und bindet die Website lesend ein.
Die signierte Besmir-Konfiguration bleibt die Basis. Bei der Ersteinrichtung den Aufruf in
`/srv/production/ops/control` um `-f /srv/clinks/caddy.yml` erweitern, wenn die Datei vorhanden ist.
Der importierte Caddyfile aus dem Website-Image bleibt für die bisherigen Routen zuständig.
Die Hostnamen für die API, PowerSync und Zusammenarbeit bleiben api, sync und collab unter clinks.ch.

## Zep

Alle Jobs des GitHub-Workflows Quality laufen in isolierten Einweg-KVM-VMs auf zep (keine GitHub-Hosted-Runner).
CI und Release bleiben strikt getrennt:

- **Release-Runner (`kvm`):** `clinks-ci.timer` weckt nur nach erfolgreicher Prüfung von `main` eine VM
  (`4 vCPU`, `6 GiB RAM`) für den Job `Deploy to debi` mit `production`-Secrets. Einrichtung mit
  `bash prepare-runner.sh`, `runner.sh` unter `~/.local/share/clinks-ci/kvm` und `clinks-ci.{service,timer}`
  unter `~/.config/systemd/user`. Der Timer prüft jede Minute den neuesten Push. Diagnose mit
  `journalctl --user -u clinks-ci.service`.
- **CI-Runner (`kvm-ci`):** `clinks-ci-jobs@1.timer` und `clinks-ci-jobs@2.timer` führen bis zu zwei parallele
  Einweg-VMs für `ui-plan` (`2 vCPU`, `2 GiB RAM`), `verify` (`4 vCPU`, `8 GiB RAM`) sowie `integration`, `e2e`
  und `e2e-remote` (`4 vCPU`, `6 GiB RAM`) mit `4 GiB` ephemerer Swap-Datei und ohne Production-Secrets aus. `select-ci-job.py` lehnt Fork-PRs (`head_repository !=
besart951/clinks`) und `Deploy to debi` ab. Einrichtung einmalig mit `bash prepare-ci-runner.sh`
  (Basis `ci-base.qcow2` mit Node 26.13.1, pnpm 12.21.0, Google Chrome + `/etc/clinks-ci-chrome-ready`, `gh`,
  `psql` und vorgepullten Docker-Images), dann `ci-runner.sh` (0700) und `select-ci-job.py` (0600) nach
  `~/.local/share/clinks-ci/kvm-ci` kopieren, `clinks-ci-jobs@.service` und `clinks-ci-jobs@.timer` unter
  `~/.config/systemd/user` installieren und mit `systemctl --user daemon-reload && systemctl --user enable --now
clinks-ci-jobs@1.timer clinks-ci-jobs@2.timer` aktivieren. Diagnose mit
  `journalctl --user -u 'clinks-ci-jobs@*.service'`.

Ein inaktiver Runner zwischen Aufträgen ist normal. Beim Aktualisieren einer Basis zuerst die zugehörigen Timer
pausieren und laufende Aufträge abwarten.

## Debi

Die Betriebsdateien aus diesem Verzeichnis unter /srv/clinks als root installieren (0700).
Bootstrap erzeugt Schlüssel, Datenbank und Netze. Die isolierte Datenbank ist für PowerSync mit
logischer Replikation eingerichtet. Kein früheres Archiv einspielen. Den Gate-Befehl unter
/usr/local/sbin/clinks-deploy-gate und den Empfänger unter /usr/local/sbin/clinks-receive installieren.
Nur ein eingeschränkter SSH-Schlüssel für debian mit forced command und sudo auf den Empfänger ist
für GitHub vorgesehen. Im Environment production werden CLINKS_RELEASE_KEY und CLINKS_PROVIDER_ENV
als Secrets sowie CLINKS_RELEASE_HOST als SSH-Hostschlüsselzeile und optional CLINKS_SUPPORT_EMAIL verwendet.
Das Provider-Secret benötigt S3_ENDPOINT, S3_BUCKET, S3_REGION, AWS_ACCESS_KEY_ID,
AWS_SECRET_ACCESS_KEY, SMTP_URL und MAIL_FROM. Für den direkten Upload erlaubt der bestehende versionierte Bucket
CORS nur für `https://codelinks.clinks.ch` mit GET, HEAD und PUT und den Headern `content-type` und
`x-amz-*`. Die Speicheradresse muss auch in der Content Security Policy der Web-App stehen. Bei
einem blockierten Browserzugriff überträgt die angemeldete Sitzung die Datei über die API.

Pro Datei gelten maximal 1 000 000 Byte. Das Betreiberlimit `tenants.document_quota_bytes` beträgt
standardmässig 1 GiB je Mandant. Ältere Fassungen und Dateien im Papierkorb belegen weiterhin Platz.
Eine wiederhergestellte Referenz zählt nur einmal. Der Papierkorb für versionierte Dateien stellt
keine Freigaben oder Verknüpfungen wieder her. Er benötigt keinen eigenen Dienst. Eine
Aufbewahrungssperre (Object Lock) wird dadurch nicht eingerichtet.

Die Einweg-VM baut anhand der Eingabeprüfsummen nur geänderte Komponenten. Der Empfänger prüft main
und SHA-256, legt vor Migrationen eine Sicherung an und schaltet die Webdateien über einen Symlink um.
Die Container-Limits betragen 512 MiB für PostgreSQL, 384 MiB für API und PowerSync je Dienst,
128 MiB für Collaboration. Kein Build und kein separater Webserver auf debi. Die Videokonvertierung
ist in diesem Profil aus. Allgemeine Änderungen an den Betriebsdateien selbst müssen auch auf dem
jeweiligen Host installiert werden.

## Betrieb und Rücknahme

Für die HTTP-Prüfungen zuerst `check-http.py` unter `/srv/clinks` installieren, dann `activate.sh` und `check.sh`
zusammen aktualisieren. Beim Start wartet `python3 check-http.py --wait-for-jwks` bis zu sechs Versuche auf
die öffentlichen Schlüssel. Der vollständige Aufruf `python3 check-http.py` akzeptiert für API, JWKS, Web-App
und PlanerLink nur direkte Antworten mit HTTP 200 und dem erwarteten Inhalt. Für den alten Pfad `/workspace`
bleibt HTTP 410 erforderlich. Das Zeitlimit beträgt pro Abruf zehn Sekunden.

Für die Sicherungsprüfung zuerst `backup-set.py` neben `backup.sh`, `check.sh` und `drill.sh` unter `/srv/clinks`
installieren, dann die drei Skripte zusammen aktualisieren. Die Dateien werden auf dem Host gepflegt.
Die bereits laufende Version der Anwendung ersetzt sie nicht. Vor und nach dem Wechsel als root
aus `/srv/clinks` eine Sicherung und eine isolierte Rückspielprobe ausführen.

Nach dem ersten Release die clinks-maintenance-Units installieren. Die Timer für backup, drill und
check sichern täglich, prüfen sonntags eine Wiederherstellung in einem isolierten kurzlebigen Container
und prüfen alle 15 Minuten die Dienste. Der Zustand steht im systemd-Journal. Lokale rootgeschützte
Sicherungen unter /srv/clinks/backups enthalten die Anwendungsdaten, Rollen und Schlüssel. PowerSync
kann seine Metadaten aus der Anwendungsdatenbank neu aufbauen. Eine unabhängige externe Kopie und
die Sicherung der extern gespeicherten Objekte sind damit nicht abgedeckt.

Erst nach der Prüfung der erforderlichen Dateien und des Prüfsummenverzeichnisses erhält eine Sicherung
ihren endgültigen Namen. Der Betriebscheck prüft den neuesten veröffentlichten Satz und meldet fehlende,
leere oder mindestens 25 Stunden alte Dumps. Die vollständige Prüfsummenprüfung erfolgt vor dem Restore.
Wenn die Migrationstabelle beim Sichern bereits existiert, muss die Liste der wiederhergestellten Migrationen
mit der gesicherten Liste übereinstimmen. Bei alten Sätzen ohne Liste prüft die Probe die Rollen und
die positive Anzahl an Migrationen und meldet die eingeschränkte Prüfung. Eine leere Datenbank vor der
Erstinstallation eignet sich nicht für diese Abnahme.

Unter /srv/clinks zeigt current auf die aktive Konfiguration, previous auf deren Vorgänger.
Bei einer fehlgeschlagenen Anwendungsprüfung wird automatisch zurückgeschaltet.
Für eine manuelle Rücknahme als root im selben Verzeichnis
`flock release.lock bash activate.sh "$(readlink previous)"` verwenden. Migrationen müssen
abwärtskompatibel bleiben. Datenbankstände werden nie automatisch überschrieben.
Vor dem Umschalten auf eine ältere Datenbank zuerst Schreibzugriffe sperren, das aktuelle System
sichern, die passende Sicherung in einem separaten Cluster verifizieren und die Schlüssel abgleichen.

## Reguläre Zwei-Faktor-Anmeldung pausieren

Die API liest `AUTH_REGULAR_LOGIN_MFA_PAUSED` aus der Betreiberkonfiguration (`/srv/clinks/config/api.base`)
beim Start. Standard ist `false`. Mit `true` können reguläre Benutzer nach
geprüftem Passwort eine Sitzung eröffnen. Konten mit Plattformzugang behalten
die Anmeldeprüfung. Einmalcodes für E-Mail-Verifikation und die Bestätigung
beim Entfernen eines Authenticators gelten weiterhin. Für die Wiederaufnahme
den Wert auf `false` setzen und die API neu erstellen. Bereits ausgestellte
Sitzungen behalten ihre normale Laufzeit.
