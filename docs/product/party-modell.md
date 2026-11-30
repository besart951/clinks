# Party-Modell: eine Identität, mehrere Rollen

Stand 30.11.2026. Ersetzt den flachen Kontakt (`contacts`) und baut auf [Rollen und Merkmalen](kontakt-merkmale.md) auf.
In der Oberfläche heisst eine Party weiterhin «Kontakt»; die Adresse einer Kontaktseite bleibt `/contacts/<id>`.

## Warum

Der flache Kontakt hielt alles in einer Zeile: Name, eine E-Mail, eine Telefonnummer, eine Adresse, dazu Felder, die
nur für Patient:innen oder Klient:innen gelten (AHV-Nummer, Versichertennummer, Abrechnungsart). Das führte zu drei
Problemen:

1. **Doppelte Personen:** Wer Mitarbeiter:in und Patient:in ist, brauchte zwei Kontakte oder mischte berufliche und
   private Angaben.
2. **Ein Wert pro Art:** Es gab nur eine Adresse und eine E-Mail. Eine Rechnungsadresse oder die Nummer der Praxis
   liess sich nicht von der privaten trennen.
3. **Leere Felder:** Gesundheitsfelder lagen auf jedem Kontakt, auch auf Lieferanten.

## Aufbau

Zusammensetzen statt erben: Eine Party ist die Identität. Alles Weitere sind eigene Datensätze, die auf sie zeigen.
Im Code gibt es dafür kein `extends`; Typen werden zusammengesetzt (`TenantOwned<…> & { … }`), und ein
`PartyAggregate` hält die Teile nebeneinander.

| Teil                | Tabelle                                                                                   | Inhalt                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Party               | `parties`                                                                                 | Art (`person`, `organization`), Anzeigename, Sprache, Notizen, Merkmale, Newsletter |
| Profil              | `party_people`, `party_organizations`                                                     | Vor- und Nachname, Geburtsdatum bzw. Firmenname, Rechtsform, UID                    |
| Kontaktpunkte       | `party_contact_points`                                                                    | Kanal (E-Mail, Telefon, Mobile, Fax, Website) und Kontext (privat, geschäftlich, …) |
| Adressen            | `party_addresses`                                                                         | Kontext (privat, geschäftlich, Rechnung, Pflege, Post)                              |
| Arbeitsverhältnisse | `party_employments`                                                                       | Person arbeitet für Organisation, mit Funktion und Zeitraum                         |
| Rollen              | `party_roles`                                                                             | Klient:in, Patient:in, Mitarbeiter:in, Kostenträger, Zuweiser, Lieferant            |
| Facetten            | `client_facets`, `patient_facets`, `employee_facets`, `finance_facets`, `referrer_facets` | Felder, die nur mit einer Rolle Sinn ergeben                                        |
| Beziehungen         | `party_links`                                                                             | Angehörige, Notfallkontakt, Hausärzt:in, Versicherer, Kostenträger, Beistand        |

Regeln und Typen stehen in `packages/domain/src/party*.ts`, die Tabellen in
`packages/db/migrations/0043_party_role_model.sql`.

## Regeln

- **Profil und Party teilen den Schlüssel.** `party_people.id` ist die `id` der Party. Die Datenbank prüft das, und
  ein Fremdschlüssel über `(tenant_id, party_id, kind)` verhindert ein Personenprofil an einer Organisation.
- **Der Anzeigename kommt vom Profil.** Der Server setzt `parties.display_name` bei jedem Schreiben des Profils
  (`computePartyDisplayName`). Die Oberfläche zeigt den Namen aus dem Profil, damit er auch ohne Verbindung stimmt.
- **Ein Haupteintrag pro Kontext.** Pro Party, Kanal, Kontext und Arbeitsverhältnis gibt es höchstens einen
  Kontaktpunkt mit `is_primary`, bei Adressen pro Party, Kontext und Arbeitsverhältnis. Ein Teilindex erzwingt das;
  der Server stuft den bisherigen Haupteintrag zurück, wenn ein neuer kommt.
- **Wer wofür erreichbar ist, bestimmt der Zweck.** `toContactable(aggregate, purpose)` wählt E-Mail, Telefon und
  Adresse für `general`, `billing` oder `care`. Rechnungen nehmen die Rechnungsadresse, Einsätze die Pflegeadresse,
  und beide fallen auf die übrigen Einträge zurück. Module ausserhalb der Kontakte kennen nur diese schmale Sicht.
- **Rollen und Facetten folgen Lizenz und Recht.** Wie bisher: `canSeePartyRole` und `canSetPartyRole`; für Facetten
  `canSeeFacet` und `canSetFacet`. Row-Level-Security filtert Rollen und Facetten pro Rolle.
- **Mandantentrennung in jedem Fremdschlüssel.** Verweise zwischen Mandantentabellen laufen über `(tenant_id, id)`.
  Eine Zeile kann damit nicht auf eine Party eines anderen Mandanten zeigen, auch wenn jemand eine fremde ID kennt.
- **Löschen.** Mit der Party gehen Profil, Kontaktpunkte, Adressen, Arbeitsverhältnisse, Rollen, Facetten und
  Beziehungen. Rechnungen, Verordnungen, Verlaufseinträge und Einsatzbedarf halten ihre Party fest: Das Löschen wird
  abgelehnt, archivieren bleibt möglich. Termine, Aufgaben und Mails verlieren nur den Bezug.
- **Zusammenführen.** `POST /parties/merge` führt zwei Parties gleicher Art in einem Schritt zusammen
  (`planPartyMerge`): Kontaktpunkte, Adressen, Rollen, Merkmale und Beziehungen werden vereint, Notizen
  zusammengefügt, alle Verweise wandern zur Party, die bleibt. Der Dialog entscheidet vorher Name, Geburtsdatum und
  Sprache und speichert sie auf der Party, die bleibt.

## In der Web-App

- `data/parties.ts` liefert die Lesesicht `PartyView` (Party, Aggregat, Name und die drei `Contactable`-Sichten) über
  `loadPartyViews` und `loadPartyView`.
- `data/party-writes.ts` legt eine Party mit ihren Teilen an (`createParty`), ändert sie (`updateParty`) und löscht sie
  mit Rückgängig (`removeParty`). Das Formular wird vor dem ersten Schreiben ganz geprüft, damit keine Party ohne
  Profil entsteht.
- Stammdatenzeilen speichern über `savePartyField` auf dem Datensatz, aus dem der Wert gelesen wurde: Profil, Party
  oder der gezeigte Kontaktpunkt bzw. die gezeigte Adresse.
- Felder einer Rolle (AHV-Nummer, Versichertennummer, Abrechnungsart) liegen auf der Facette der Rolle und werden mit
  `savePatientField` gespeichert.
- Der frühere Text «Arbeitgeber» ist ein Arbeitsverhältnis zu einer Organisation (Abschnitt «Arbeitsverhältnisse» auf
  der Kontaktseite). Der CSV-Import legt die Organisation an, wenn es sie noch nicht gibt.

## Offen

- Kontaktpunkte und Adressen pro Kontext in der Oberfläche bearbeiten. Heute zeigt und ändert die Kontaktseite den
  Eintrag, den die allgemeine Sicht wählt; weitere Einträge entstehen über Import und Zusammenführen.
- Facetten für Mitarbeiter:in, Kostenträger und Zuweiser haben noch keine eigenen Felder in der Oberfläche.
- Eine eigene Meldung, wenn das Löschen abgelehnt wird, weil Rechnungen oder eine Dokumentation die Party nennen.
