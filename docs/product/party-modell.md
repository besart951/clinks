# Party-Modell: eine Identität, mehrere Rollen

Stand 01.12.2026. Ersetzt den flachen Kontakt (`contacts`) und baut auf [Rollen und Merkmalen](kontakt-merkmale.md) auf.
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

Regeln und Typen stehen in `packages/domain/src/contacts/party*.ts`, die Tabellen in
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
  `canSeeFacet` und `canSetFacet`. Row-Level-Security filtert Rollen und Facetten pro Rolle und Person. Wer eine Party
  ist und wie man sie erreicht (Party, Profil, Kontaktpunkte, Adressen, Arbeitsverhältnisse), ist Mandantendaten wie
  Termine oder Aufgaben: Die API liest Name und Adresse für eine Rechnung, eine Erinnerung oder eine abgelegte Mail
  auch für Personen ohne Kontaktrecht und prüft das Recht jeder Anfrage selbst; Geräte erhalten diese Zeilen nur über
  die Sync-Streams mit `contacts.read`.
- **Mandantentrennung in jedem Fremdschlüssel.** Verweise zwischen Mandantentabellen laufen über `(tenant_id, id)`.
  Eine Zeile kann damit nicht auf eine Party eines anderen Mandanten zeigen, auch wenn jemand eine fremde ID kennt.
- **Löschen.** Mit der Party gehen Profil, Kontaktpunkte, Adressen, Arbeitsverhältnisse, Rollen, Facetten und
  Beziehungen. Darum löscht nur, wer jede Rolle und Facette der Party setzen darf, auch solche, die er nicht sieht
  (sonst 403). Rechnungen, Verordnungen, Verlaufseinträge und Einsatzbedarf halten ihre Party fest: Das Löschen wird
  abgelehnt (`error.ws.party_in_use`), archivieren bleibt möglich. Termine, Aufgaben und Mails verlieren nur den Bezug.
- **Zusammenführen.** `POST /parties/merge` führt zwei Parties gleicher Art in einem Schritt zusammen
  (`planPartyMerge`): Kontaktpunkte, Adressen, Rollen, Merkmale und Beziehungen werden vereint, Notizen
  zusammengefügt, alle Verweise wandern zur Party, die bleibt, auch Beziehungen einer Rolle, die die Person nicht
  sieht. Leere Felder der Party, die bleibt, füllt der Server aus der anderen. Was der Dialog für Name, Geburtsdatum
  und Sprache entscheidet, wird danach gespeichert und gilt, auch wenn es leer ist. Ein Abmeldelink, der an die
  zusammengeführte Party ging, meldet die Party ab, die bleibt.
- **Pflegepersonal erhält wenig.** Zu einem freigegebenen Einsatz kommen Name, Pflege- und Privatadresse und die
  Pflege- und Privatnummern der Klient:in aufs Gerät, dazu Notfallkontakt und Hausärzt:in mit ihren Nummern. Rechnungs-
  und Geschäftsangaben bleiben draussen.

## In der Web-App

- `data/parties.ts` liefert die Lesesicht `PartyView` (Party, Aggregat, Name und die drei `Contactable`-Sichten) über
  `loadPartyViews` und `loadPartyView`.
- `data/party-writes.ts` legt eine Party mit ihren Teilen an (`createParty`), ändert sie (`updateParty`) und löscht sie
  mit Rückgängig (`removeParty`). Das Formular wird vor dem ersten Schreiben ganz geprüft, damit keine Party ohne
  Profil entsteht.
- Die Kontaktseite führt **alle** Kontaktpunkte und Adressen einer Party in den Abschnitten «Kontaktpunkte» und
  «Adressen» (`ContactPoints`, `ContactAddresses` mit `ContactPointsModel`, `ContactAddressesModel`): hinzufügen,
  in der Zeile bearbeiten, entfernen (mit Rückgängig) und «Als Haupteintrag festlegen». Kanal, Kontext und
  «Haupteintrag» stehen als Text unter dem Wert.
- Beziehungen und Arbeitsverhältnisse stehen in derselben Zeilenform: Name oben, Art oder Funktion darunter, Aktionen
  im ⋯-Menü. Leere Abschnitte (Kontaktpunkte, Adressen, Merkmale, Beziehungen, Arbeitsverhältnisse, Notizen) und leere
  Seitenkarten (Termine, Rechnungen, Aufgaben, Mails) sind ausgeblendet. «Feld hinzufügen» bei den Stammdaten blendet
  einen Abschnitt mit offenem Formular ein; wird es abgebrochen, verschwindet der Abschnitt wieder.
  - Der erste Eintrag eines Kanals und Kontexts ist der Haupteintrag, jeder weitere nicht. Wechselt ein Eintrag den
    Kontext, wird er dort nur Haupteintrag, wenn es noch keinen gibt.
  - «Haupteintrag» ist nur markiert, wo es eine Wahl gibt (mehrere Einträge im selben Kanal und Kontext). Ein
    einzelner Eintrag braucht keine Marke.
  - Beim Wechsel stuft die Web-App den bisherigen Haupteintrag selbst zurück und setzt dann den neuen
    (`makeMainEntry`). So stimmt die Anzeige auch ohne Verbindung, und der Server muss nichts nachziehen.
  - Im Kontext «Geschäftlich» können Personen über «Feld hinzufügen» ein Arbeitsverhältnis wählen. Jeder Arbeitgeber hat seine eigenen Haupteinträge. Der Organisationsname steht beim Eintrag. Beim Zusammenführen doppelter Arbeitsverhältnisse wechseln die geschäftlichen Kontaktdaten zum erhaltenen Arbeitsverhältnis.
  - «Bezeichnung» ergänzt Kontaktpunkte, etwa mit «Direktwahl». «Adresszusatz» und «Land» ergänzen Adressen. Als Standard gilt die Schweiz. Für andere Länder sind internationale Postleitzahlen mit Buchstaben und Leerzeichen möglich. Der Adresszusatz erscheint auf der Korrespondenz. Der QR-Code enthält die strukturierten Adressfelder und das Landeskennzeichen.
- Die Stammdaten der Kontaktseite zeigen darum nur noch, wer die Party ist (Name, Geburtsdatum, Sprache). In der
  Patient:innen- und der Klient:innenakte bleiben Telefon, E-Mail und Adresse Stammdatenzeilen: Sie zeigen den
  Eintrag, den der Zweck wählt (Pflege), und speichern über `savePartyField` auf genau diesem Datensatz. Das
  Kontaktformular (neuer Kontakt, «Bearbeiten» in der Liste) bearbeitet weiterhin die Einträge der allgemeinen Sicht.
- Felder einer Rolle (AHV-Nummer, Versichertennummer, Abrechnungsart) liegen auf der Facette der Rolle und werden mit
  `savePatientField` gespeichert.
- Der frühere Text «Arbeitgeber» ist ein Arbeitsverhältnis zu einer Organisation (Abschnitt «Arbeitsverhältnisse» auf
  der Kontaktseite). Der CSV-Import legt die Organisation an, wenn es sie noch nicht gibt.

Mitarbeitende, Kostenträger und Lieferanten sowie Zuweiser haben eigene Abschnitte auf der Kontaktseite. Optionale Attribute lassen sich pro Rolle über «Feld hinzufügen» bearbeiten. Nur die Teamverwaltung kann Mitarbeitende mit einem Konto verbinden.

Newsletter-Einwilligungen enthalten die bestätigte Adresse. Bei mehreren Kontaktpunkten wählt die Praxis die Adresse
im Einwilligungsdialog. Kampagnen erreichen ausschliesslich die aktive Adresse, solange sie beim Kontakt vorhanden ist.
Nach einem Merge oder Adresswechsel gilt ein vorhandener Abmeldelink weiterhin für das ursprüngliche Postfach.
