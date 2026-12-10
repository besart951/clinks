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
- **Ankunftsfenster als Orientierung**: Beim Ziehen eines Einsatzes zeigt das Raster das Ankunftsfenster der
  Klientin. Der Einsatz landet dort, wo er losgelassen wird; liegt er ausserhalb, sagen das die Vorschau (amber, mit
  «ausserhalb») und danach die Meldung. «Zuweisen» und «Automatisch einteilen» schlagen zuerst Zeiten im Fenster vor.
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
