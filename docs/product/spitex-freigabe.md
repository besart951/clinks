# Spitex: Wochenplan freigeben

Planende erstellen den Einsatzplan in Ruhe. Mitarbeitende sehen ihre Einsätze erst, wenn die Woche freigegeben
ist, und dann nur lesend.

## Wer was sieht

| Berechtigung      | Sieht                                                                  | Typische Rolle            |
| ----------------- | ---------------------------------------------------------------------- | ------------------------- |
| `spitex.read`     | den ganzen Plan samt Entwürfen, alle Klient:innen                      | Planende, Administration  |
| `spitex.write`    | wie `spitex.read`, und plant Einsätze                                  | Planende                  |
| `spitex.release`  | gibt eine Woche frei und entzieht die Freigabe (braucht `spitex.read`) | Leitung                   |
| `spitex.own.read` | nur die eigenen Einsätze freigegebener Wochen                          | «Spitex-Pflege» (Vorlage) |

Die geschützte Rolle «Benutzer» enthält jedes Leserecht, also auch den ganzen Plan. Mitarbeitende, die nur ihre
eigenen Einsätze sehen sollen, bekommen deshalb eine eigene Rolle mit nur `spitex.own.read`
(Einstellungen → Rollen → Neue Rolle, dann im Team zuweisen).

## Ablauf

1. Planen wie bisher. Die Woche steht auf «Entwurf».
2. «Woche freigeben»: Jede Person sieht im Kalender (Liste mit «Nur meine») ihre Einsätze dieser Woche, mit Name, Adresse und
   Telefon der Klient:in, Leistung, Ankunftsfenster und Notiz zum Einsatz. Sie bekommt eine Benachrichtigung
   und, wenn sie E-Mails eingeschaltet hat, eine Mail. In der Mail steht nur die Woche und ein Link.
3. Änderungen nach der Freigabe gelten sofort. Betroffene werden benachrichtigt (bei einer Umteilung beide), der
   Einsatz ist als «Geändert» oder «Neu» markiert. Mehrere Änderungen innert einer halben Stunde ergeben eine
   Nachricht.
4. «Freigabe entziehen»: Die Woche ist wieder ein Entwurf und verschwindet von den Geräten der Mitarbeitenden.

Offene Einsätze (noch niemandem zugewiesen) sieht auch nach der Freigabe nur die Planung.

## Technik in Kürze

- `spitex_week_releases` hält die freigegebenen Wochen (Montag, in der Zeitzone des Mandanten). Trigger setzen
  daraus `appointments.published`.
- Row-Level Security und die Sync-Streams (`spitex_planning`, `my_visits`, `visit_clients`) lesen dieses Feld.
  Entwürfe und fremde Einsätze kommen gar nicht auf das Gerät der Mitarbeitenden.
- Freigeben und Entziehen laufen über `/sync/write` und stehen im Aktivitätsprotokoll.

## Springer-Reserve

In der Spitex-Einsatzplanung öffnet die Leitung einen Einsatz und verwaltet die Springer-Reihenfolge. Der erste verfügbare Eintrag ist an der Reihe. Die Leitung kann eine Absage festhalten und zur nächsten Person wechseln. Erst die bestätigte Übernahme weist den Einsatz dieser Person zu. In den eigenen Einsätzen im Kalender erscheint die Zuweisung bei freigegebener Woche. Die Reihenfolge ist nur für die Einsatzplanung sichtbar.

## Beim Einspielen

- Nach `pnpm db:migrate` das Leserecht der Replikation erneuern (neue Tabelle):
  `GRANT SELECT ON ALL TABLES IN SCHEMA public TO clinks_replication;`
- PowerSync neu starten, damit es die geänderte `sync-config.yaml` lädt.
- Bestehende Konten mit der Rolle «Benutzer» sehen weiterhin den ganzen Plan, bis sie auf die neue Rolle
  umgestellt sind.

## Tätigkeit, Bedarf und Einsatz

In der Klientenakte öffnet «Einsatz planen» die Felder für Tätigkeit, Datum, Beginn und Dauer. Notizen und Ankunftsfenster sind bei Bedarf aufklappbar. Ohne «Wiederholen» entsteht ein einzelner offener Spitex-Termin ohne Bedarfsserie.

### Wiederholen

Mit «Wiederholen» erscheinen Abstand, Zeiteinheit und «Planen bis». Die Vorschau zeigt bis zu vier Daten. Der Knopf nennt die Gesamtzahl der offenen Einsätze. Vorgeschlagen werden vier Wochen, höchstens 93 Kalendertage sind pro Zeitraum möglich. Das Enddatum zählt mit.

- **Tage** – Der erste Einsatz liegt auf «Planen ab». Bei einem Abstand von 3 Tagen folgen auf Montag der Donnerstag, Sonntag und Mittwoch. Wochenenden und Feiertage zählen mit.
- **Wochen** – Einen oder mehrere Wochentage wählen. Vorausgewählt ist der Wochentag des Startdatums. Bei einem Abstand von 2 Wochen und der Auswahl Montag und Donnerstag finden beide Einsätze in jeder zweiten Kalenderwoche statt. Die erste Woche mit einem passenden Tag ab «Planen ab» zählt als erste Einsatzwoche.

«Nächsten Zeitraum planen» behält den Rhythmus bei, auch nach einer Pause oder einem Monatswechsel. Ein manuell geändertes Startdatum legt den Rhythmus neu fest. Verschobene oder abgesagte Einzeltermine beeinflussen ihn nicht. Zweimal tägliche Tätigkeiten erhalten zwei Bedarfspositionen. Geplant wird in der Zeitzone des Mandanten.

Alle Einsätze einer Serie haben dieselbe Bedarfs-ID in `appointments.series_id` und eine eigene Termin-UUID. Die Planung kann einen Einsatz verschieben, zuweisen oder absagen. Der nächste Zeitraum beginnt nach dem letzten geplanten Zeitraum und kann andere Wochentage oder Tätigkeiten verwenden. Abgeschlossene, abgesagte und individuell veränderte Termine behalten ihren Inhalt. Die Planung erzeugt keine persönlichen Zuweisungen, Abrechnungen oder Verordnungen. Für Mitarbeitende gilt die bestehende Wochenfreigabe.

### Übernahme aus Besmir

Für den Gesamttransfer nach Homecare24 gilt der [Betriebsablauf mit isolierter Probe und Rücknahme](../ops/besmir-transfer.md).

1. Originalfelder und Quell-IDs im geschützten Mapping aufbewahren. Eine Tätigkeit aus einem Namensfeld als Vorschlag am passenden Bedarf oder Einzeltermin erfassen. Kontaktadresse, private Telefonnummer und allgemeine Kontakthinweise gehören weiterhin zum Kontakt.
2. Den Kontakt über die bestätigte Identität und den Bedarf je Quellkontakt und Bedarfs-ID auflösen. Gleichnamigkeit oder ein Hinweis wie «mittags» reichen nicht zur Festlegung von Person, Wiederholung und Uhrzeit.
3. Bereits geplante Termine mit ihrer eigenen UUID, tatsächlichen Zeiten und bestätigter Bedarfs-ID übernehmen. Bei einem Snapshot über `/sync/import` werden aus Bedarfen keine zusätzlichen Termine generiert. Termine ohne bestätigte Zuordnung bleiben in der Ausnahmeliste. Bedarfe ohne bestätigte Planungsparameter bleiben zunächst im Importentwurf.
4. Vor dem Entfernen eines importierten Tätigkeitsvermerks am Kontakt die tatsächlich zugeordneten Zieltermine prüfen. Ausschliesslich den exakt übernommenen Textabschnitt entfernen. Bei fehlendem Beleg bleiben die Angaben im geschützten Zwischenstand.
5. Erst nach dem Stichtag einen neuen Zeitraum explizit planen. Vor dem Commit UUIDs und Mengen vergleichen; eine Wiederholung desselben Imports darf die Zahl der Einsätze nicht erhöhen.

## Monatsabschluss und Verordnungen

Für jeden Einsatz mit erfassten Leistungen gilt der Kalendertag des Beginns in der Zeitzone des Mandanten.
Der erste und der letzte Gültigkeitstag zählen mit. Bei einer Überschneidung gilt die Verordnung mit dem
späteren Beginn. Bei gleichem Beginn entscheidet die höhere UUIDv7, damit App und Server dieselbe Fassung wählen.

Jede so verwendete Verordnung zählt pro Person und Monat einmal mit ihrem vollen Monatskontingent. Bei 60 Minuten
B bis zum 15. November und 120 Minuten B ab dem 16. November ergibt das 180 Minuten B, falls in beiden Zeiträumen
Leistungen erfasst wurden. Bei Einsätzen nur in der zweiten Hälfte sind es 120 Minuten. Eine erst im Dezember
gültige Verordnung zählt im November nie.

Die anrechenbaren Minuten werden je Einsatz und Kategorie zusammengezählt und einmal auf fünf Minuten aufgerundet,
mindestens auf zehn Minuten bei erbrachter Leistung. Liegt die Summe mehr als fünf Prozent über dem Monatssoll
oder fehlt an einem Einsatztag die Verordnung, braucht es beim Abschluss eine Begründung. Der gespeicherte
Abschluss bleibt bestehen, bis eine berechtigte Person ihn wieder öffnet.

## Persönliche Erinnerung bei fehlendem Pflegebericht

Die API prüft erledigte KLV-Einsätze **24 Stunden nach dem Einsatzende**. Das lässt Zeit für
den Abgleich eines offline erfassten Berichts. Die Fachregel ist dieselbe wie in der Übersicht der
fehlenden Berichte. Ein Bericht ohne Einsatzbezug am selben lokalen Tag macht die Zuordnung unklar.
Solche Lücken prüft das Büro in der Übersicht.

Die Aufgabe «Dokumentation ergänzen» geht nur an die aktuell zugewiesene Person. Diese braucht ein
aktives Konto im Mandanten, die Module Spitex und Planner sowie `spitex.read`, `spitex.write`,
`calendar.read` und `planner.read`. Das Recht auf eigene freigegebene Einsätze allein erlaubt keinen
Bericht über diesen Schreibweg. Wenn die Berechtigungen fehlen, bleibt die Lücke in der Übersicht.
Die Karte enthält weder Klientennamen noch klinischen Text. Der Link in der Aufgabe öffnet den zugehörigen
Kalendereintrag. Es gibt keine zusätzliche E-Mail oder Push-Mitteilung.

- Nach dem Synchronisieren eines verknüpften Berichts oder nach einem Storno schliesst die API
  nur die zugehörige Erinnerung. Manuell erstellte Aufgaben bleiben bestehen.
- Bei einem Wechsel entfällt der bisherige Zugriff. Die neue zuständige Person erhält dieselbe
  Aufgabe, sofern sie die Rechte hat. Fällt die Zuweisung weg, wird die Erinnerung zurückgezogen.
- Wer `planner.write` besitzt, kann eine Erinnerung manuell abschliessen. Der Abschluss bleibt
  erhalten, auch nach einer Änderung des Einsatzes. Den Bericht ersetzt das Erledigen nicht.

Der Hintergrunddienst berücksichtigt beim Start mit Migration `0088_report_tasks.sql` auch
bestehende erledigte Einsätze. Er prüft pro Minute bis zu 100 fällige Einträge. Einträge in der
Aktivität verweisen auf die Aufgabe, ohne Angaben aus der Akte zu übernehmen.

### Einführung im Betrieb

1. In Produktion bleibt der Dienst zunächst aus. Die Migration sammelt fällige Prüfungen bereits.
   Lokal läuft er standardmässig mit den aktuellen Regeln. Bei älteren lokalen Diensten zuerst
   `REPORT_TASK_WORKER=false` setzen.
2. In PowerSync prüfen, dass die neue Version des Streams `tasks` aktiv ist. Die allgemeine Abfrage
   muss `report_visit_id IS NULL` enthalten, die private Abfrage muss Empfänger und Zuweisung prüfen.
3. Erst dann `REPORT_TASK_WORKER=true` in der API-Umgebung setzen (auf debi in `config/api.base`
   für die nächste Auslieferung) und die API neu starten. Mit zwei Testkonten die Sichtbarkeit prüfen.
4. Bei einer Rücknahme den Dienst ausschalten und die privaten Sync-Regeln beibehalten. Alte Regeln
   würden bereits erstellte Aufgaben an alle mit Planner-Leserecht übertragen.
