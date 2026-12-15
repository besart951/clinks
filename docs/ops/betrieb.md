# Betrieb – wenn etwas schiefgeht

Für die Person, die gerade Bereitschaft hat. Die Einrichtung steht in [livegang.md](livegang.md), die technischen
Details (englisch) in [infra/production/README.md](../../infra/production/README.md) und für den Server debi in
[infra/production/debi/README.md](../../infra/production/debi/README.md). Hier steht, was in welcher Lage zu tun ist.

**Grundregel:** Erst den Zustand sichern und verstehen, dann ändern. Nichts in der Datenbank von Hand korrigieren,
bevor ein aktuelles Backup bestätigt ist.

Bei verzögerten Änderungen auf debi die [Zustellung, Replikation und Ressourcen prüfen](sync-betrieb.md#wenn-gespeicherte-änderungen-fehlen). Dort sind auch die Grenzen des Lasttests und die Rücknahme des Rollenprofils beschrieben.

## Zuerst: wo stehen wir?

| Frage                         | Wo nachsehen                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| Antworten die Dienste?        | `monitor.sh` (Exit-Status und Ausgabe); `https://api…/health`                                       |
| Stimmt die Konfiguration?     | `pnpm ops:check -- --config-dir "$CONFIG_DIR"` – sagt auf Deutsch, was fehlt                        |
| Was sagen die Dienste selbst? | `docker compose -p clinks-live logs --since 30m api` (ebenso `collab`, `caddy`, `powersync`)        |
| Fehler in der Web-App?        | Als Super-Administrator `/#/admin` → «Fehlerprotokoll»; im API-Log `"event":"client.error"`         |
| Wer hat was getan?            | In der App «Aktivität»: Änderungen und das Öffnen von Patienten- und Klientenakten                  |
| Läuft die Synchronisation?    | `ops:check` «Konfiguration powersync.env» und «Datenbank»; `monitor.sh` meldet stehende Replikation |

## 1 · Das Deployment bricht bei der Migration ab

**Was passiert ist:** `receive.sh` führt die Migrationen aus, _bevor_ es die neuen Container startet. Jede Datei
läuft in einer eigenen Transaktion. Schlägt eine fehl, wird nur sie zurückgerollt; frühere Dateien desselben
Deployments bleiben angewendet. Das Skript bricht ab, die alten Container laufen weiter.

1. Fehlermeldung im Deploy-Log lesen (Dateiname und SQL-Fehler).
2. Prüfen, ob die App noch funktioniert: Der alte Code läuft jetzt gegen ein Schema, das um die bereits
   durchgelaufenen Dateien weiter ist. Migrationen fügen fast immer nur hinzu; dann merkt der alte Code nichts.
3. Die fehlgeschlagene Datei korrigieren. Sie steht nicht in `schema_migrations`, gilt also als nicht angewendet und
   darf geändert werden. **Bereits angewendete Dateien nie ändern.**
4. Mit `pnpm test:integration` prüfen (legt eine frische Datenbank an und wendet alle Migrationen an), dann neu
   deployen.

## 2 · Eine Migration ist durchgelaufen, aber falsch

Es gibt keine Rückwärts-Migrationen. Zwei Wege:

- **Vorwärts korrigieren (der Normalfall):** eine neue Migration schreiben, die den Fehler behebt (Spalte wieder
  entfernen, Einschränkung lockern, Daten zurückrechnen). Das geht immer, solange keine Daten verloren sind.
- **Zurück auf einen Zeitpunkt (nur bei Datenverlust):** Point-in-Time-Recovery der Datenbank auf kurz vor dem
  Deployment. Das verwirft _alle_ Änderungen seither, auch die der Kundinnen und Kunden.
  1. API und Collab stoppen, damit nichts mehr geschrieben wird.
  2. Wiederherstellen wie in `pitr-drill.sh` geübt; danach `verify-restored-database.sql` laufen lassen.
  3. Den Commit mit der Migration auf `main` zurücknehmen (`git revert`) und pushen, damit der Code zur
     wiederhergestellten Datenbank passt.
  4. PowerSync neu starten und mit `ops:check` prüfen, dass die Replikation läuft. Geräte laden ihre Daten neu;
     Änderungen, die noch auf einem Gerät warteten, werden erneut hochgeladen.
  5. Betroffene Mandanten informieren: Welcher Zeitraum fehlt.

Der zweite Weg ist im Echtbetrieb noch nie gegangen worden. Vor dem Pilot einmal mit dem echten Archiv üben und
die Dauer notieren (Block 8 in [livegang.md](livegang.md)).

## 3 · Die App ist nicht erreichbar

| Symptom                                     | Prüfen und beheben                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Browser: Zertifikat oder keine Verbindung   | DNS der vier Hostnamen; `docker compose -p clinks-live logs caddy`                                          |
| Seite lädt, Anmeldung schlägt fehl          | `https://api…/health`; API-Log; Datenbank erreichbar? (`ops:check` «Datenbank»)                             |
| Anmeldung geht, Daten bleiben alt           | PowerSync-Log; Replikations-Slot (`monitor.sh`); `PS_JWKS_URI` (`ops:check`)                                |
| Alles langsam, dann Fehler                  | Platte voll? (`df -h`), Speicher? (`free -h`); Datenbank-Verbindungen ausgeschöpft?                         |
| Nach einem Deployment geht etwas nicht mehr | Den Commit auf `main` zurücknehmen (`git revert`) und pushen: das Deployment veröffentlicht den Stand davor |
| Keine Mails                                 | `ops:check` «E-Mail»; `monitor.sh` meldet eine Warteschlange, die niemand abarbeitet                        |

Ein Neustart der Dienste verliert keine Daten: `docker compose -p clinks-live restart api collab`. Zähler der
Rate-Limits und Sitzungen liegen in der Datenbank und überleben ihn.

## 4 · Schlüssel

| Schlüssel            | Wechseln                                                                                                     | Verloren                                                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SIGNING_KEY`        | Neuen erzeugen (`pnpm --filter @clinks/api keys`), den alten öffentlichen 30 Tage in `PREVIOUS_PUBLIC_KEYS`  | Neuen erzeugen. Geräte holen sich mit ihrem Refresh-Token neue Zugangstoken; niemand muss sich neu anmelden.                                                                               |
| `STORAGE_SECRET_KEY` | Kein Wechsel vorgesehen: ein neuer Wert wirkt wie ein Verlust (rechts). Vor dem Produktivbetrieb unkritisch. | **Nicht ersetzbar.** Unlesbar werden: S3-Schlüssel der Mandanten, 2FA-Geheimnisse, DKIM-Schlüssel der Mail-Domains und die verschlüsselten Vertrags-PDFs. Versandte Links werden ungültig. |
| Datenbank-Passwörter | Im Anbieter-Portal ändern, in `api.env` und `powersync.env` nachziehen, Dienste neu starten                  | Über das Anbieter-Portal zurücksetzen                                                                                                                                                      |
| restic-Passwort      | `restic key add`, danach den alten Schlüssel entfernen                                                       | **Nicht ersetzbar:** Die Backups sind ohne es unlesbar.                                                                                                                                    |

`STORAGE_SECRET_KEY` und das restic-Passwort gehören darum an zwei getrennte, sichere Orte (Passwortmanager und
eine Kopie ausserhalb), genauso wie die Backups selbst.

**Verdacht, dass `STORAGE_SECRET_KEY` abgeflossen ist:** neuen Wert eintragen und die Dienste neu starten. Alles
mit dem alten Verschlüsselte ist danach unlesbar: Mandanten geben ihre S3-Schlüssel neu ein, Personen richten 2FA
neu ein, Mail-Domains werden neu verbunden. Zusätzlich die S3-Schlüssel der Mandanten bei ihrem Anbieter erneuern
lassen. Einen Wechsel mit Übergang gibt es bewusst nicht, solange CLinks nicht produktiv ist
([#515](https://github.com/besart951/clinks/issues/515)).

## 5 · Verdacht auf unbefugten Zugriff

1. **Zugang schliessen:** Einstellungen › Team › Person «Abmelden» (beendet alle ihre Geräte) oder deaktivieren.
   Als Betreiber: das Passwort der Person zurücksetzen lassen.
2. **Umfang klären:** «Aktivität» nach der Person filtern. Dort stehen ihre Änderungen und welche Patienten- und
   Klientenakten sie geöffnet hat. Anmeldungen, fehlgeschlagene Versuche und Sperren stehen im Audit (`auth.sign_in`,
   `auth.sign_in_failed`, `auth.locked`).
3. **Absichern:** Einstellungen › Team › «Zwei-Faktor-Anmeldung für alle verlangen».
4. **Rechtlich abklären,** ob eine Meldung an den EDÖB und an die Betroffenen nötig ist (Verletzung der
   Datensicherheit, Art. 24 DSG). Zeitpunkt, Umfang und Massnahmen schriftlich festhalten.

Grenze des Zugriffsprotokolls: Die App liest lokal, darum meldet das Gerät das Öffnen einer Akte. Ein manipuliertes
Gerät kann das unterdrücken; was die API und die Synchronisation ausgeliefert haben, steht nicht pro Akte im Log.

## 6 · Abhängigkeiten aktuell halten

Alle Versionen sind fest. `.github/dependabot.yml` schlägt montags Aktualisierungen vor: kleine und Patch-Versionen
gesammelt, grosse einzeln, jede frühestens eine Woche nach Erscheinen. Sicherheitsupdates kommen sofort. Ein
Vorschlag wird wie jeder PR gemergt, wenn die vier Prüfungen grün sind; bei grossen Versionen vorher das Änderungslog
lesen.
