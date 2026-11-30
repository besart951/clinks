# Kontakte einordnen: Rollen und Merkmale statt freier Tags

Stand 30.11.2026. Ein Plan, noch nicht umgesetzt. Eine Kontaktliste für alle Module bleibt das Ziel (Backlog §2);
geändert wird, _wie_ ein Kontakt eingeordnet wird.

## Ausgangslage

- `contacts.tags` ist eine freie Liste von Texten (jsonb). Der `TagEditor` schlägt bekannte Tags vor, nimmt aber
  jeden neuen Text an.
- Einige Tags tragen Logik, als deutscher Text im Code:
  - `Klient:in` füllt die Spitex-Klient:innenliste und die Auswahl im Einsatz.
  - `Patient:in` füllt die Physio-Patient:innen.
  - `Kostenträger` (Seed) und `Import` (CSV) sind blosse Texte.
- Tags dienen auch als Filter in der Kontaktliste und als Zielgruppe für Kampagnen. Newsletter-Formulare vergeben
  sie als kommagetrennten Text, und beim Zusammenführen werden sie vereinigt.

Probleme:

1. **Tippfehler und Doppel:** «Klientin», «Klient:in» und «klient:in » sind drei verschiedene Werte. Ein Kontakt
   mit dem falschen Wert fehlt still in der Klient:innenliste. Genau das ist passiert.
2. **Feste Sprache:** Logik hängt an einem deutschen Wort. Auf Englisch zeigt die Oberfläche trotzdem «Klient:in».
3. **Keine Ordnung:** Gemischt in einer Liste liegen eine Rolle mit Wirkung (Klient:in), eine Einwilligung
   (Newsletter, dafür gibt es schon `newsletter`), eine Herkunft (Import) und frei gewählte Etiketten.
4. **Keine Steuerung:** Jede Person mit `contacts.write` kann neue Werte erfinden.
5. **Gesundheitsdaten:** Ob jemand Klient:in oder Patient:in ist, sind Gesundheitsdaten. Als gewöhnlicher Tag sind
   diese Angaben frei als Kampagnen-Zielgruppe wählbar.

## Ziel: drei Arten, einen Kontakt einzuordnen

| Art         | Wer legt fest                    | Beispiele                                                         | Wirkung                                 |
| ----------- | -------------------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| **Rolle**   | das Produkt (fest, übersetzt)    | Klient:in, Patient:in, Kostenträger, Zuweiser:in                  | Listen, Felder, Rechte, Synchronisation |
| **Merkmal** | der Betrieb (Katalog, verwaltet) | Region, Herkunft, Pflegestufe, Etiketten                          | Filter, Auswertung, Zielgruppe, Planung |
| **Feld**    | das Produkt (Wert pro Kontakt)   | Sprache, Versicherer, Abrechnungsart, Newsletter-Status (gibt es) | Formulare, Rechnungen, Mails            |

Freier Text bleibt nur, wo er hingehört: Notizen und Namen. Eingeordnet wird immer durch Auswahl.

### Rollen (fest)

- Sie sind als Schlüssel in `packages/domain` definiert (`client`, `patient`, `payer`, `referrer`, `supplier`), und
  ihre Beschriftung kommt aus dem Katalog (de-CH/en-US).
- Ein Kontakt kann mehrere Rollen haben, zum Beispiel Klient:in und Patient:in.
- Eine Rolle ist nur wählbar, wenn ihr Modul gebucht ist (Klient:in braucht Spitex, Patient:in braucht Physio).
  Ist ein Modul nicht mehr gebucht, bleiben die Rollen erhalten, sind aber nicht mehr sichtbar.
- **Bedienung:** Im Kontaktformular gibt es einen Abschnitt «Rollen» mit Schaltern. «Neue:r Klient:in» und
  «Neue:r Patient:in» setzen die Rolle selbst, wie heute.
- **Wirkung:**
  - Die Klient:innen- und Patient:innenlisten, die Kontaktauswahl im Einsatz und die Felder für die Pflege (AHV,
    Versicherungsnummer, Abrechnungsart) gehen von der Rolle aus.
  - Die Rollen Klient:in und Patient:in gelten als Gesundheitsdaten. Als Kampagnen-Zielgruppe sind sie nicht wählbar.
  - Für die Synchronisation auf Geräte von Mitarbeitenden ändert sich nichts: Dort kommen weiterhin nur die Klient:innen der eigenen Einsätze an, und zwar über den Einsatz, nicht über die Rolle.

### Merkmale (Katalog des Betriebs)

- Die Verwaltung liegt unter Einstellungen → Kontakte → Merkmale. Es gibt **Kategorien** mit **Optionen**:
  - Kategorie: Name, _eine_ oder _mehrere_ Optionen pro Kontakt, optional nur für eine Rolle (zum Beispiel
    «Pflegestufe» nur bei Klient:innen), Reihenfolge, archiviert.
  - Option: Bezeichnung, Farbe, Reihenfolge, archiviert.
- **Vorschläge beim Anlegen des Betriebs, je Branche** (der Betrieb kann alles umbenennen oder löschen):
  - Spitex: «Region» (eine, z. B. Biel, Lyss, Aarberg), «Klient:innen-Status» (eine: Anfrage, Warteliste, aktiv,
    pausiert, beendet), «Zuweisung durch» (eine: Hausarzt, Spital, Angehörige, selbst).
  - Physio: «Zuweisung durch», «Schwerpunkt» (mehrere).
  - Alle: «Etiketten» (mehrere), der Ersatz für die freien Tags.
- Im Kontakt wählt man pro Kategorie nur aus den Optionen: ein Auswahlfeld bei _eine_, eine Mehrfachauswahl mit
  Suche bei _mehrere_. «Neue Option …» erscheint nur mit dem neuen Recht `contacts.labels.manage`. Wer es nicht hat,
  sieht nur die bestehenden Optionen.
- **Umbenennen** wirkt überall, denn gespeichert ist die ID der Option, nicht ihr Text.
- **Archivieren:** Die Option bleibt an bisherigen Kontakten sichtbar (grau), lässt sich aber nicht mehr neu wählen.
- **Zusammenführen** von zwei Optionen räumt Doppel auf.
- Die Merkmale-Verwaltung zeigt pro Option, wie viele Kontakte sie tragen.

### Felder

- **Sprache:** bisher Freitext, neu eine Auswahl aus einer festen Liste (de, fr, it, en, …). Das wirkt später für
  Mails und Ausdrucke.
- **Versicherer:** bleibt vorerst Text. Später kommt eine Auswahl aus Kontakten mit der Rolle Kostenträger (siehe
  «Beziehungen»).
- **Newsletter:** bleibt der Einwilligungsstatus `newsletter` und ist _kein_ Merkmal. Das heutige Tag «Newsletter»
  im Seed geht in diesem Status auf.

## Datenmodell

Alle Änderungen kommen als neue Migrationen. IDs sind UUIDv7, alles läuft mit RLS pro Betrieb.

- `contacts.roles jsonb` enthält eine Liste von Rollenschlüsseln. Die API prüft sie gegen die Liste in `packages/domain`.
- `contact_label_groups`: `id`, `tenant_id`, `name`, `multiple bool`, `role text null`, `position`, `archived`,
  Revision.
- `contact_labels`: `id`, `tenant_id`, `group_id`, `name`, `color`, `position`, `archived`, Revision.
- `contacts.labels jsonb` enthält eine Liste von Options-IDs. Dazu gibt es keine eigene Verknüpfungstabelle, damit
  Synchronisation und Offline-Bearbeitung beim Kontakt bleiben (letzte Änderung pro Feld gewinnt).
- **Die API prüft:**
  - Optionen gehören zum Betrieb und sind nicht archiviert.
  - Bei _eine_ gibt es höchstens eine Option pro Kategorie, und rollengebundene Kategorien nur bei passender Rolle.
  - Neue Optionen nur mit `contacts.labels.manage`.
- **Synchronisation:** Beide Katalogtabellen kommen in die Sync-Streams des Büros. Für Geräte der Pflege ändert
  sich nichts.
- **Datenmigration pro Betrieb:**
  1. `Klient:in` → Rolle `client`, `Patient:in` → `patient`, `Kostenträger` → `payer`. Diese Tags fallen weg.
  2. `Newsletter` → nichts. Die Einwilligung steht schon in `newsletter`, ein blosser Tag ist keine Einwilligung.
  3. Alle übrigen Tags werden Optionen der Kategorie «Etiketten». Schreibweisen, die sich nur in Gross-/Kleinschreibung
     oder Leerzeichen unterscheiden, werden zu einer Option.
  4. `contacts.tags` bleibt eine Version lang nur lesend erhalten und wird dann entfernt.

## Oberfläche

- **Kontaktformular und Kontaktseite:** die Abschnitte «Rollen» (Schalter) und «Merkmale» (pro Kategorie eine
  Auswahl). Der freie `TagEditor` fällt weg.
- **Kontaktliste:** Filter pro Rolle und pro Kategorie (mehrere Optionen = oder, mehrere Kategorien = und), die
  Merkmale als farbige Chips in der Liste und eine Spaltenwahl.
- **Klient:innen / Patient:innen:** Die Listen gehen von der Rolle aus. Spitex kann zusätzlich nach Region und Status
  filtern. Später kann der Plan nach Region gruppieren.
- **Kampagnen:** Die Zielgruppe ergibt sich aus Merkmalen und Einwilligung. Rollen mit Gesundheitsbezug sind nicht
  wählbar.
- **Newsletter-Formulare:** Optionen auswählen statt Text mit Kommas.
- **CSV-Import:** Spalten werden Kategorien zugeordnet. Unbekannte Werte werden mit dem Recht angelegt, sonst mit
  Hinweis übersprungen. Statt des Tags «Import» merkt sich jeder Import eine eigene Herkunft.
- **Kontakte zusammenführen:** Rollen und Optionen werden vereinigt. Bei Kategorien mit _eine_ und zwei
  verschiedenen Werten wird nachgefragt.

## Etappen (je ein PR)

1. **Rollen:** Schlüssel in `domain`, Migration mit Datenübernahme, Schalter im Formular, Klient:innen- und
   Patient:innenlisten auf Rollen. Dazu der Fix «1 Einsätze» → «1 Einsatz».
2. **Katalog:** Tabellen, API mit Prüfungen und Recht, Sync, Einstellungsseite «Merkmale» und
   Branchenvorschläge.
3. **Auswahl am Kontakt:** Formular, Kontaktseite, Liste und Filter; Migration der freien Tags nach «Etiketten».
   Der `TagEditor` wird entfernt.
4. **Folgen:** Kampagnen-Zielgruppe, Newsletter-Formulare, CSV-Import, Zusammenführen, Sprache als Auswahl.
5. **Spitex:** Region und Klient:innen-Status in Klient:innenliste und Planung (zum Beispiel beendete
   Klient:innen nicht mehr in der Kontaktauswahl und Bedarf nur bei «aktiv»).

Jede Etappe bringt ihre Tests mit: Regeln in `domain` (Unit), API-Prüfungen und RLS (Integration) und die Bedienung
(e2e, Desktop und Handy).

## Später: Beziehungen zwischen Kontakten

Rollen sagen, _was_ ein Kontakt ist. Für die Pflege zählt aber auch, _zu wem_ er gehört: die Angehörigen einer
Klientin, ihre Hausärztin und ihre Krankenkasse. Das wird eine eigene Tabelle `contact_links` (Kontakt A, Kontakt B,
Art: Angehörige:r, Hausärzt:in, Kostenträger, Beistand). Sie zeigt auf beiden Kontaktseiten und kann später auch
Rechnungsempfänger und Notfallkontakt liefern.

## Offene Fragen an den Owner

1. Wer darf Optionen anlegen: nur die Administration, oder zusätzlich eine Rolle «Büro»?
2. Welche Kategorien sollen die Branchenvorschläge enthalten? Fehlt etwas Typisches, zum Beispiel
   «Pflegestufe/Bedarfsstufe» bei Spitex?
3. Soll eine beendete Klientin automatisch die Rolle verlieren, oder bleibt die Rolle mit dem Status «beendet»?
   Vorschlag: Die Rolle bleibt, wegen Verlauf und Rechnungen.
4. Sollen «Beziehungen» vor Etappe 4 kommen, weil Angehörige für die Pflege wichtig sind?
