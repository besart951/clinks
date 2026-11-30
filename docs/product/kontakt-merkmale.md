# Kontakte einordnen: Rollen und Merkmale statt freier Tags

Stand 30.11.2026. Umgesetzt in sechs Etappen (siehe unten). Seit dem [Party-Modell](party-modell.md) heissen die
Tabellen `parties`, `party_roles` und `party_links` und die Typen `PartyRole` und `PartyLink`; die Regeln hier gelten
unverändert. Eine Kontaktliste für alle Module bleibt das Ziel (Backlog §2);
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
- Ein Kontakt kann mehrere Rollen haben. In einem Betrieb mit Spitex _und_ Physio kann dieselbe Person Klient:in und
  Patient:in sein, und jedes Modul sieht nur seine eigene Rolle (siehe [Sichtbarkeit](#sichtbarkeit-lizenz-und-rechte)).
- **Bedienung:** Im Kontaktformular gibt es einen Abschnitt «Rollen» mit Schaltern, aber nur für die Rollen, die
  jemand setzen darf. «Neue:r Klient:in» und «Neue:r Patient:in» setzen die Rolle selbst, wie heute.
- **Wirkung:**
  - Die Klient:innen- und Patient:innenlisten, die Kontaktauswahl im Einsatz und die Felder für die Pflege (AHV,
    Versicherungsnummer, Abrechnungsart) gehen von der Rolle aus.
  - Die Rollen Klient:in und Patient:in gelten als Gesundheitsdaten. Als Kampagnen-Zielgruppe sind sie nicht wählbar.
  - Für die Synchronisation auf Geräte von Mitarbeitenden ändert sich nichts: Dort kommen weiterhin nur die
    Klient:innen der eigenen Einsätze an, und zwar über den Einsatz, nicht über die Rolle.

## Sichtbarkeit: Lizenz und Rechte

Eine feste Rolle gehört zu einem Modul. Ob man sie sieht, filtert oder setzt, entscheiden die Lizenz (ist das Modul
gebucht?) und die Rechte der eigenen Rolle im Betrieb. Eine Patientin der Physio erscheint deshalb nie in der Spitex.
Sie ist dort auch nicht als Patientin erkennbar.

| Rolle      | Modul (Lizenz) | sehen und filtern | setzen und entfernen | Gesundheitsdaten |
| ---------- | -------------- | ----------------- | -------------------- | ---------------- |
| `client`   | Spitex         | `spitex.read`     | `spitex.write`       | ja               |
| `patient`  | Physio         | `physio.read`     | `physio.write`       | ja               |
| `payer`    | Finanzen       | `finance.read`    | `finance.write`      | nein             |
| `referrer` | – (alle)       | `contacts.read`   | `contacts.write`     | nein             |
| `supplier` | Finanzen       | `finance.read`    | `finance.write`      | nein             |

Diese Tabelle lebt als Code in `packages/domain` (siehe [Code](#code-feste-aufzählungen-als-text)), nicht nur hier.

- **Lizenz:** Ist das Modul nicht gebucht, ist die Rolle für alle unsichtbar und lässt sich nicht setzen. Die
  Einträge bleiben in der Datenbank und erscheinen wieder, wenn das Modul wieder gebucht wird.
- **Recht zum Sehen:** Ohne das Recht zum Sehen gibt es weder Chip noch Filter noch Liste. Die Rolle kommt auch
  nicht als Daten auf das Gerät. Ein Spitex-Büro ohne `physio.read` erfährt nicht, wer in der Physio ist, auch nicht
  über die Entwicklerwerkzeuge.
- **Recht zum Setzen:** Den Schalter gibt es nur mit dem Recht zum Setzen. Die API lehnt das Setzen ohne Recht oder
  ohne Lizenz ab (Fehlermeldung aus dem Katalog).
- **Die Kontakte selbst** bleiben eine gemeinsame Basis (`contacts.read`): Name, Adresse und Telefon sieht, wer
  Kontakte sehen darf. Nur die Rollen und die daran gebundenen Merkmale und Felder (etwa Pflegestufe, AHV) sind
  getrennt.
- **Merkmal-Kategorien mit Rolle** (zum Beispiel «Pflegestufe» nur für `client`) übernehmen genau die Sichtbarkeit
  und die Rechte dieser Rolle.
- **Listen und Auswahlen** zeigen nur ihre Rolle: Spitex zeigt Klient:innen, Physio zeigt Patient:innen. Die
  Kontaktliste filtert nur nach Rollen, die man sehen darf.

### Merkmale (Katalog des Betriebs)

- Die Verwaltung liegt unter Einstellungen → Kontakte → Merkmale. Es gibt **Kategorien** mit **Optionen**:
  - Kategorie: Name, _eine_ oder _mehrere_ Optionen pro Kontakt, optional nur für eine Rolle (zum Beispiel
    «Pflegestufe» nur bei Klient:innen), Reihenfolge, archiviert.
  - Option: Bezeichnung, Farbe, Reihenfolge, archiviert.
- **Vorschläge beim Anlegen des Betriebs, je Branche** (der Betrieb kann alles umbenennen oder löschen):
  - Spitex, bewusst schlank:
    - «Region» (eine, z. B. Biel, Lyss, Aarberg).
    - Der Klient:innen-Status (Anfrage, aktiv, pausiert, im Spital, beendet) ist kein Merkmal, sondern ein fester
      Wert der Rolle, weil die Planung davon abhängt (Etappe 6).
    - «Zuweisung durch» (eine: Hausarzt, Spital, Angehörige, selbst).
    - «KLV-Leistungsgruppen» (mehrere, nur bei Klient:innen): A Abklärung, Beratung und Koordination,
      B Untersuchung und Behandlung, C Grundpflege (Art. 7 Abs. 2 KLV). Die Gruppe B braucht eine ärztliche Anordnung,
      die Gruppen A und C nicht. Das ist eine Grundlage für eine spätere Prüfung der Qualifikation beim Zuweisen.
  - Physio: «Zuweisung durch», «Schwerpunkt» (mehrere).
  - Alle: «Etiketten» (mehrere), der Ersatz für die freien Tags.
- Im Kontakt wählt man pro Kategorie nur aus den Optionen: ein Auswahlfeld bei _eine_, eine Mehrfachauswahl mit
  Suche bei _mehrere_. «Neue Option …» erscheint nur mit dem neuen Recht `contacts.labels.manage`. Dieses Recht steckt
  standardmässig in den Rollen Administration und Büro. Wer es nicht hat, sieht nur die bestehenden Optionen.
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

- `contact_roles`: `contact_id`, `tenant_id`, `role text` (CHECK auf die Schlüssel), ein Eintrag pro Rolle. Rollen
  liegen in einer eigenen Tabelle und nicht als Liste im Kontakt, aus zwei Gründen:
  - Die Sync-Streams liefern pro Rolle nur an Berechtigte. Das geht mit Zeilen, nicht mit einem Feld in einer
    gemeinsamen Zeile.
  - Wer eine Rolle nicht sieht, kann sie beim Speichern des Kontakts nicht versehentlich überschreiben oder löschen.
    Setzen und Entfernen sind eigene Schreibvorgänge.
- `contact_label_groups`: `id`, `tenant_id`, `name`, `multiple bool`, `role text null`, `position`, `archived`,
  Revision.
- `contact_labels`: `id`, `tenant_id`, `group_id`, `name`, `color`, `position`, `archived`, Revision.
- `contacts.labels jsonb` enthält eine Liste von Options-IDs. Dazu gibt es keine eigene Verknüpfungstabelle, damit
  Synchronisation und Offline-Bearbeitung beim Kontakt bleiben (letzte Änderung pro Feld gewinnt).
- **Die API prüft:**
  - Optionen gehören zum Betrieb und sind nicht archiviert.
  - Bei _eine_ gibt es höchstens eine Option pro Kategorie, und rollengebundene Kategorien nur bei passender Rolle.
  - Neue Optionen nur mit `contacts.labels.manage`.
- **Synchronisation:**
  - `contact_roles` kommt pro Rolle in einen eigenen Stream, gefiltert nach gebuchtem Modul und Recht zum Sehen.
  - Die Katalogtabellen kommen in die Streams des Büros. Kategorien mit Rolle werden nur an Berechtigte geliefert.
  - Für Geräte der Pflege ändert sich nichts.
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

1. **Rollen** (umgesetzt):
   - Schlüssel und Rechte-Tabelle in `domain`, getestet.
   - Tabelle `contact_roles` mit Migration und Datenübernahme, API mit Lizenz- und Rechteprüfung, Streams pro Rolle,
     Integrationstests (RLS, Sync, «Physio nicht in Spitex»).
   - Schalter im Formular, Klient:innen- und Patient:innenlisten auf Rollen.
   - Dazu der Fix «1 Einsätze» → «1 Einsatz».
2. **Katalog** (umgesetzt): Tabellen, API mit Prüfungen und dem Recht `contacts.labels.manage` (Administration und
   Büro), Sync, Einstellungsseite «Merkmale» und Branchenvorschläge. Vorgezogen aus Etappe 3: die Auswahl im
   Formular und auf der Kontaktseite, Merkmale in der Liste und der Filter.
3. **Auswahl am Kontakt** (umgesetzt, mit Etappe 5): Migration 0040 macht aus jedem freien Tag eine Option der
   Gruppe «Etiketten» (auch in Anmeldeformularen und Kampagnen); die Textspalten und der `TagEditor` sind entfernt.
4. **Beziehungen zwischen Kontakten** (umgesetzt: Tabelle `contact_links` mit Rolle wie die Merkmale, Abschnitt
   «Beziehungen» auf Kontakt-, Klient:innen- und Patient:innenseite, Notfallkontakt und Hausärzt:in in «Meine Einsätze»;
   Migration 0041 macht aus dem Versicherer-Text eine Beziehung «Krankenkasse» zu einer Firma; vorgezogen, weil Angehörige, Hausärztin und Krankenkasse für den
   Spitex-Alltag zentral sind):
   - Tabelle `contact_links` (Kontakt A, Kontakt B, Art als feste Aufzählung: Angehörige:r, Hausärzt:in,
     Kostenträger, Beistand, Notfallkontakt).
   - Anzeige und Pflege auf beiden Kontaktseiten.
   - Für Mitarbeitende im Einsatz: Notfallkontakt und Hausärztin mit Telefon, nur zur Klientin der eigenen Einsätze.
   - Die Arten folgen denselben Sichtbarkeitsregeln: Die Hausärztin einer Klientin sieht nur, wer die Klientin sieht.
5. **Folgen** (umgesetzt; der Versicherer kam mit Etappe 4): Kampagnen wählen ihre Zielgruppe nach Merkmalen (eines pro Gruppe,
   alle Gruppen), Anmeldeformulare geben Merkmale für alle Kontakte, der CSV-Import liest eine Spalte «Merkmale»,
   Zusammenführen vereinigt die Merkmale (bei einer Auswahl gewinnt der behaltene Kontakt), die Sprache ist eine
   feste Auswahl. Der Versicherer als Beziehung zur Krankenkasse folgt mit Etappe 4.
6. **Spitex** (umgesetzt: der Status ist ein fester Wert der Klient:innen-Rolle, `client-status.ts`, Migration 0042
   übernimmt die Optionen der Gruppe «Klient:innen-Status»; Liste mit Status- und Merkmalfilter, Status auf der
   Klient:innenseite, API und Demo prüfen Einsätze und Bedarf): Region und Klient:innen-Status in Klient:innenliste und Planung (zum Beispiel beendete
   Klient:innen nicht mehr in der Kontaktauswahl, Bedarf nur bei «aktiv», während «pausiert» oder «im Spital» keine
   neuen Einsätze).

Jede Etappe bringt ihre Tests mit: Regeln in `domain` (Unit), API-Prüfungen und RLS (Integration) und die Bedienung
(e2e, Desktop und Handy).

## Code: feste Aufzählungen als Text

Feste Werte wie Rollen, Status oder Arten werden so geschrieben, dass eine Erweiterung an jeder vergessenen Stelle
einen Compile-Fehler gibt. Gespeichert, gefiltert und übertragen werden sie trotzdem als Text (`'client'`), in der
Datenbank, in URLs (`?role=client`), in JSON und in den Sync-Tabellen.

```ts
// packages/domain/src/contact-roles.ts
export const contactRoles = ['client', 'patient', 'payer', 'referrer', 'supplier'] as const;
export type ContactRole = (typeof contactRoles)[number]; // 'client' | 'patient' | …

/** Pro Rolle: Modul und Rechte. Eine neue Rolle kompiliert erst, wenn sie hier steht. */
export const contactRoleAccess = {
	client: { module: 'spitex', see: 'spitex.read', set: 'spitex.write', health: true },
	patient: { module: 'physio', see: 'physio.read', set: 'physio.write', health: true },
	payer: { module: 'finance', see: 'finance.read', set: 'finance.write', health: false },
	referrer: { module: null, see: 'contacts.read', set: 'contacts.write', health: false },
	supplier: { module: 'finance', see: 'finance.read', set: 'finance.write', health: false },
} as const satisfies Record<ContactRole, RoleAccess>;

/** Für Text von aussen (URL, Import, alte Daten): prüft statt zu casten. */
export function isContactRole(value: string): value is ContactRole {
	return (contactRoles as readonly string[]).includes(value);
}
```

- **Jede Zuordnung als `satisfies Record<ContactRole, …>`:** Rechte, Beschriftung
  (`Record<ContactRole, ProductTranslationKey>`, damit auch ein fehlender Katalogtext ein Fehler ist), Icon und
  Farbe. Eine neue Rolle zeigt jede Stelle, an der etwas fehlt.
- **`switch` endet mit `default: return unreachable(role)`** (`unreachable(value: never): never` in `domain`).
  Damit wird auch ein vergessener `case` zum Compile-Fehler.
- **Eine einzige Liste als Quelle** für alles Weitere:
  - Zod nimmt `z.enum(contactRoles)`, und die OpenAPI-Typen und das Dart-Enum der App werden daraus erzeugt (dort
    prüft Dart den `switch` ebenso).
  - Die Datenbank hat eine `CHECK`-Bedingung. Weil SQL das TypeScript nicht kennt, vergleicht ein Integrationstest
    die `CHECK`-Werte aus `pg_constraint` mit `contactRoles`. Fehlt eine Migration, schlägt CI fehl.
- **Kein TypeScript-`enum`:** Die API läuft mit `node src/main.ts` (Node entfernt die Typen nur und unterstützt kein
  `enum`). Zudem bleibt ein `as const`-Text ein gewöhnlicher String, der ohne Umwandlung in JSON, SQL und URLs passt.
  Das Muster gilt schon für `appointmentKinds` und `invoiceStatuses` und wird hier zur Regel
  ([`packages/domain/AGENTS.md`](../../packages/domain/AGENTS.md)).

## Entscheide (30.11.2026)

1. **Optionen anlegen:** ein eigenes Recht `contacts.labels.manage`, standardmässig in den Rollen Administration und
   Büro.
2. **Branchenvorschläge:** schlank halten. Für Spitex kommen die KLV-Leistungsgruppen dazu.
3. **Beendete Klient:innen:** Die Rolle `client` bleibt erhalten, der Status geht auf «beendet». «Pausiert» und
   «im Spital» sind von Anfang an im Status vorgesehen.
4. **Beziehungen:** werden als Etappe 4 vor die übrigen Folgen gezogen.
