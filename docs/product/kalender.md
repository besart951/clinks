# Kalender: Termine, Einsätze und Aufgaben an einem Ort

Der Kalender ist der eine Navigationspunkt für alles mit einem Datum: Termine (Physio, Besprechungen), Spitex-Einsätze
und Aufgaben. Früher lagen dieselben Daten auf vier Seiten (Kalender, Spitex › Planung, Meine Einsätze, Planner). Die
Fachbereichsakten bleiben eigene Punkte: Physio › Patient:innen, Spitex › Klient:innen · Leistungen · Zeit.
Vorhaben: [#443](https://github.com/besart951/clinks/issues/443).

## Bedienung

- **Ansichten als Tabs**: Kalender · Team · Liste · Board. Ein Tab wechselt die Darstellung derselben Daten, ohne die
  Seite zu verlassen. Ansichten ohne Recht erscheinen nicht; bleibt nur eine übrig, entfällt die Tab-Leiste.
- **Zeitraum als eigener Schalter**: Tag · Woche · Monat, je nach Ansicht (Team nur Tag, Board Tag oder Woche, das
  Aufgaben-Board ohne Zeitraum).
- **Filter als Chips**: Termine · Aufgaben, Nur meine, Terminarten, Personen, auf dem Board «Abgesagte». Auf dem
  Board wählen die Typ-Chips einen Typ.
- **Wochenplanung** im Tourenplan. Der Stift auf der Klientenkarte zeigt Montag bis Sonntag mit der Anzahl Einsätze je Tag.
  Im gewählten Tag lassen sich mehrere Einsätze mit Tätigkeit, Leistung, Notizen und Dauer erfassen. Wunschbeginn und
  Wunschende sind freiwillig. Eine Änderung gilt wahlweise für einen Einsatz, für die restliche Woche bis Sonntag oder
  ab dem gewählten Tag für die Serie. Die Vorschau zählt auch geschützte Termine. Zugewiesene, einzeln geänderte,
  abgerechnete und erledigte Einsätze bleiben bei Serienänderungen bestehen. Kontaktdaten sind über «Weitere Aktionen» erreichbar.
- Über die Anzahl geplanter Einsätze auf der Karte öffnet sich die Wochenübersicht mit Terminauswahl und wiederkehrenden Zuweisungen.
  Für eine wiederkehrende Zuweisung braucht der Einsatz eine Uhrzeit. Einsätze ohne Wunschzeit bleiben frei zuteilbar.
- **Zuweisen** durch Ziehen am Namen oder an der freien Kartenfläche wählt den zeitlich nächsten offenen Einsatz
  nach Wunschzeit oder Ankunftsfenster. Haben alle Einsätze nur eine Dauer, gilt die Reihenfolge auf der Karte.
  Eine einzelne Einsatzzeile oder ein Block unter «Offene Einsätze» wählt gezielt diesen Besuch. Einsätze ohne Wunschzeit
  bleiben bis zur Zuteilung auf der Karte und zählen bei der Freigabe mit.
  Die Vorschau zeigt den Einsatz mit Beginn, Ende und Dauer. Der ganze Tag ist in Fünf-Minuten-Schritten erreichbar.
  Eine Ablage ausserhalb des Wunschfensters gilt sofort. Bei der Rückgabe bleibt die ursprüngliche Wunschzeit erhalten. Bei fehlendem Platz bleibt der Einsatz offen.
  «Zuweisen» öffnet neben dem Plan die Personen, geordnet nach empfohlen, Verfügbarkeit offen und nicht verfügbar mit Grund.
  Zeigen oder Fokus auf eine Person blendet den Einsatz mit Zeit und neuer Tageslast in ihrer Zeile ein. Ein Beginn ausserhalb
  des Wunschfensters ist mit Hinweis möglich. Auf schmalen Bildschirmen öffnet sich dieselbe Ansicht als Blatt.
- **Serie** im selben Bereich wiederholt eine Zuweisung an mehreren Wochentagen. Der Kalender zeigt fünf Wochen und je Tag, ob die
  Person frei ist. Einzelne Tage lassen sich auslassen. Tage ohne freien Platz bleiben offen.
- **Verfügbarkeit** berücksichtigt hinterlegte Arbeitsfenster, Abwesenheiten, bestehende Termine und reservierte
  Buchungszeiten. Ohne bestätigten Wochenplan ist eine manuelle Zuteilung ganztags möglich. Für Vorschau,
  Zuteilung und Serienänderungen braucht es eine Verbindung zum Server. Er prüft die Verfügbarkeit beim Speichern erneut.
- **Eine Primäraktion** je Ansicht (Neuer Termin, im Tourenplan Neuer Einsatz, auf dem Aufgaben-Board Neue Aufgabe);
  Online-Buchungen, die andere Art «Neu» und der Druck der eigenen Einsätze liegen im «⋯» daneben.

| Ansicht  | Zeitraum            | Inhalt                                                                                                    |
| -------- | ------------------- | --------------------------------------------------------------------------------------------------------- |
| Kalender | Tag · Woche · Monat | Termine im Raster; fällige Aufgaben als Chips unter dem Tageskopf bzw. im Monatsfeld                      |
| Team     | Tag                 | Physio: eine Spalte pro Person. Spitex: der Tourenplan mit offenen Einsätzen, Freigabe, Wochenlast, Druck |
| Liste    | Tag · Woche · Monat | Agenda nach Tagen; Aufgaben zuoberst. Mit «Nur meine» in Spitex: die eigenen freigegebenen Einsätze       |
| Board    | Tag · Woche         | Termine nach Status (Spitex zuerst «Offen»), ziehen setzt den Status; oder Aufgaben als Kanban            |

## Rechte

- Termine mit `calendar.read`; ohne dieses Recht, aber mit `spitex.own.read`, nur die eigenen freigegebenen Einsätze
  (Kalender Tag/Woche und Liste, «Nur meine» fest, die Liste zuerst).
- Aufgaben mit dem Modul Planner und `planner.read`. Das Termin-Board braucht `calendar.read`.
- Team: Physio-Spalten mit `calendar.read`, der Tourenplan mit `spitex.read`.

## Adresse und alte Links

Der Zustand steht in der Adresse, z. B. `/calendar?view=board&unit=week&types=tasks&mine=1&hide=physio`. Ohne
Parameter gilt die zuletzt genutzte Ansicht auf dem Gerät, sonst die Vorgabe (Telefon: Tag, sonst Woche; Pflege: Liste).
Die Regeln stehen in `apps/web/src/lib/features/calendar/calendar-views.ts`.

| Alt               | Neu                                                 |
| ----------------- | --------------------------------------------------- |
| `/spitex`         | `/calendar?view=team`                               |
| `/visits?week=…`  | `/calendar?view=list&mine=1&date=…`                 |
| `/planner`        | `/calendar?view=board&types=tasks`                  |
| `/planner?task=…` | `/planner/<id>` (die Aufgabenseite bleibt)          |
| `?view=day` usw.  | `?view=calendar&unit=day` (ältere Kalenderadressen) |

Ohne gebuchtes Modul zeigen die alten Adressen «nicht gebucht» bzw. «Kein Zugriff» statt umzuleiten.

Kurzbefehle: `g k` Kalender, `g t` Aufgaben-Board, `g s` Spitex › Klient:innen.

## Warum so

Tabs sind für Ansichten derselben Daten am selben Ort, Auswahlmenüs verstecken Navigation, und unsichtbare Modi führen
zu Fehlern (NN/g). Einsatzplanungs-Software trennt Zeitskala und Ansichtstyp. Quellen und Entscheide: Plan zum
Vorhaben #443.
