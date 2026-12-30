"""Kapitel, Schrittexte und Ausschnitte. Die Seitenzahlen werden beim Erstellen vergeben."""

CHAPTERS = [
    "Willkommen und Orientierung",
    "Betrieb einrichten",
    "Team und Rollen",
    "Sicherheit und Geräte",
    "Klientinnen und Klienten",
    "Pflegeakte und Verordnung",
    "Einzelbesuche und Serien",
    "Einsatzplanung",
    "Freigabe und Stellvertretung",
    "Unterwegs im Einsatz",
    "Arbeitszeit und Ferien",
    "Leistungen und Monatsabschluss",
    "Rechnungen und Finanzen",
    "Zusammenarbeit",
    "Auswertungen",
    "Nachschlagen und Hilfe",
]
PAGES = []


def guide(ch, title, path, photo, one, two, three, note):
    PAGES.append((ch, title, path, "guide", (photo, [one, two, three]), note))


def compare(ch, title, path, left, right, note):
    PAGES.append((ch, title, path, "compare", ([left, right],), note))


def special(ch, title, path, style, note):
    PAGES.append((ch, title, path, style, (), note))


special(
    1,
    "Vom ersten Kontakt zur freigegebenen Woche",
    "Praxisbeispiel   /   Verena Baumann braucht jeden dritten Tag Begleitung.",
    "flow1",
    "Tipp|Die fünf Stationen sind anklickbar. Die Seitenzahl führt dich direkt zur Anleitung.",
)
special(
    1,
    "Vom Besuch bis zum Zahlungseingang",
    "Praxisbeispiel   /   Was die Pflegeperson erfasst und was du im Büro prüfst.",
    "flow2",
    "Wichtig|Der Leistungsabschluss erzeugt keine Rechnung. Prüfe separat, welche Positionen du wem in Rechnung stellst.",
)

guide(
    1,
    "Was steht heute an?",
    "Anmelden   /   Arbeitsbereich wählen   /   Start",
    ("start", (0, 0, 476, 268), [(52, 14, "r"), (158, 96, "r"), (396, 145, "r")]),
    (
        "Arbeitsbereich wählen",
        "Melde dich mit deinem Konto an. Prüfe oben links den Namen des Betriebs. Hier arbeiten wir in «Stille Spitex Seeland».",
    ),
    (
        "Tag überblicken",
        "Öffne «Start». Folge bei der Einrichtung den offenen Schritten. Darunter siehst du Termine, Aufgaben und offene Rechnungen.",
    ),
    (
        "Hinweise bearbeiten",
        "Öffne einen Hinweis, um zum betroffenen Eintrag zu gelangen. Über «Suchen & Aktionen» findest du auch direkt eine Person.",
    ),
    "Gut zu wissen|Alle Beispiele zeigen erfundene Daten. Die Menüs hängen von Rolle und Abo ab. Klicke oben rechts auf «Alle Kapitel», um zum Inhaltsverzeichnis zurückzukehren.",
)

guide(
    2,
    "Firma, Bankverbindung und Rechnungsversand",
    "Einstellungen   /   Firma",
    ("firma", (181, 1, 474, 308), [(306, 50, "r"), (326, 85, "r"), (400, 196, "r")]),
    (
        "Absender prüfen",
        "Klicke auf den Firmennamen oder die Adresse. Korrigiere die Angaben und prüfe unter «Erscheinungsbild» das Logo und die Markenfarbe.",
    ),
    (
        "Bankdaten hinterlegen",
        "Trage die IBAN und gegebenenfalls die QR-IBAN ein. Kontrolliere die Angaben anschliessend auf der Rechnungsvorschau.",
    ),
    (
        "Versand einstellen",
        "Lege Zahlungsfrist, Versandart und Antwortadresse fest. Öffne bei «Mahnwesen» den Punkt «Anpassen» und prüfe jede Stufe.",
    ),
    "Tipp|Einzelne Felder speichern direkt. Bei Formularen mit «Speichern» schliesst du die Änderung mit diesem Knopf ab.",
)

guide(
    2,
    "Welche Module stehen dem Team zur Verfügung?",
    "Einstellungen   /   Abo & Rechnungen   /   falls im Arbeitsbereich verfügbar",
    ("abo", (181, 1, 474, 250), [(256, 45, "r"), (307, 164, "l"), (404, 115, "r")]),
    (
        "Abo ansehen",
        "Kontrolliere unter «Dein Abo» die enthaltenen Module. Über «Abo wechseln» siehst du die verfügbaren Alternativen.",
    ),
    (
        "Spitex prüfen",
        "Suche den Schalter «Spitex» unter «Module». Prüfe auch «Finanzen», «Mail» oder «Aufgaben», falls dein Betrieb sie nutzt.",
    ),
    (
        "Kosten zuordnen",
        "Rechts findest du Zahlungsmethode und Rechnungen von CLinks. Die Rechnungen an deine Kundschaft liegen unter «Finanzen».",
    ),
    "Achtung|Ein Modulwechsel betrifft den ganzen Arbeitsbereich. Prüfe vor einer Änderung Preis und Umfang. Fehlt die Abo-Verwaltung, wende dich an den Betreiber.",
)

compare(
    3,
    "Eine Mitarbeiterin ins Team aufnehmen",
    "Einstellungen   /   Team   /   Benutzer einladen",
    (
        "team",
        (183, 0, 473, 195),
        "Platz und bestehenden Zugang prüfen",
        "Suche die Person zuerst im Team und bei «Offene Einladungen». Prüfe die freien Plätze. Klicke oben rechts auf «Benutzer einladen».",
    ),
    (
        "einladen",
        None,
        "Einladung gezielt senden",
        "Trage die persönliche E-Mail-Adresse ein. Wähle die passende Rolle und klicke auf «Einladung senden». Lass die Person den zeitlich begrenzten Link öffnen und den Zugang testen.",
    ),
    "Tipp|Die Funktion beschreibt den Beruf. Die Rolle entscheidet, welche Daten und Aktionen der Person zur Verfügung stehen.",
)

special(
    3,
    "Wer darf welche Aufgabe übernehmen?",
    "Einstellungen   /   Rollen & Rechte   /   Berechtigungen oder Matrix-Vergleich",
    "roles",
    "Wichtig|Die Tabelle zeigt die Standardvorlagen bei gebuchtem Spitex-Modul. Prüfe geänderte und eigene Rollen einzeln. Lasse mindestens einen aktiven Administrator im Betrieb.",
)

compare(
    3,
    "Pensum ändern oder einen Austritt vorbereiten",
    "Einstellungen   /   Team   /   Zeile der betroffenen Person",
    (
        "pensum",
        (323, 191, 445, 313),
        "Pensum mit Stichtag erfassen",
        "Klicke auf das Pensum. Prüfe Prozent und Wochenstunden, wähle «Gültig ab» und speichere. Im Verlauf kannst du die bisherige Sollzeit nachsehen.",
    ),
    (
        "austritt",
        None,
        "Zugang beenden und Einsätze übergeben",
        "Wähle «Weitere Aktionen» und «Deaktivieren». Kontrolliere die künftigen Einsätze. Lass das Häkchen gesetzt, damit sie in «Offene Einsätze» landen. Bestätige und teile sie neu zu.",
    ),
    "Achtung|Deaktivieren beendet den Zugriff auf diesen Arbeitsbereich. Einträge und Verlauf bleiben erhalten. Bei einer vorübergehenden Absenz genügt es, die betroffenen Einsätze umzuplanen.",
)

guide(
    4,
    "Anmeldung schützen und Sitzungen prüfen",
    "Einstellungen   /   Profil   /   Sicherheit",
    (
        "konto",
        (182, 168, 472, 312),
        [(261, 209, "r"), (441, 235, "l"), (438, 294, "lu")],
    ),
    (
        "Passwort wechseln",
        "Öffne «Passwort ändern». Gib das bisherige und das neue Passwort ein und bestätige die Änderung.",
    ),
    (
        "Zweiten Faktor einrichten",
        "Wähle «Aktivieren». Folge den Schritten für die Authenticator-App und bestätige den Code. Bewahre die Notfallcodes getrennt auf.",
    ),
    (
        "Geräte kontrollieren",
        "Prüfe «Angemeldete Geräte». Beende eine fremde Sitzung über «Abmelden». Im Teammenü kannst du ein Mitglied von allen Geräten abmelden.",
    ),
    "Wichtig|Unter «Einstellungen › Team» kannst du «Zwei-Faktor-Anmeldung für alle verlangen» einschalten. Stelle vorher sicher, dass alle Mitarbeitenden ihren Zugang einrichten können.",
)

special(
    4,
    "Ein Handy verknüpfen und Anfragen bestätigen",
    "Bei eingerichteter CLinks-App   /   Profil am Computer und Sicherheit auf dem Handy",
    "phone",
    "Achtung|Bei Verlust die Gerätesitzung widerrufen. Melde dich mit einem anderen Faktor oder einem unbenutzten Notfallcode an. Lehne unbekannte Freigabeanfragen ab.",
)

guide(
    4,
    "Eine Änderung im Betrieb nachvollziehen",
    "Aktivität   /   Suche und Filter",
    ("journal", (97, 0, 403, 180), [(173, 31, "r"), (240, 31, "r"), (279, 89, "r")]),
    (
        "Aktion suchen",
        "Öffne «Aktivität» in der Navigation. Gib bei «Aktion oder Objekt» einen Suchbegriff ein, etwa einen Teil des Namens.",
    ),
    (
        "Treffer eingrenzen",
        "Öffne die Filter, grenze die Auswahl ein und prüfe, ob du im richtigen Arbeitsbereich bist.",
    ),
    (
        "Vorgang zuordnen",
        "Lies Person, Aktion und Zeitpunkt gemeinsam. Bei einem unklaren Zugriff prüfst du die Rolle und die angemeldeten Geräte.",
    ),
    "Gut zu wissen|Das Öffnen derselben Akte durch dieselbe Person erscheint höchstens einmal in 30 Minuten. Offline erfolgte Zugriffe werden beim Abgleich nachgemeldet.",
)

compare(
    5,
    "Eine Klientin finden oder neu aufnehmen",
    "Spitex   /   Klient:innen   /   Neue:r Klient:in",
    (
        "klienten",
        (97, 0, 475, 193),
        "Zuerst suchen",
        "Suche mit Name, E-Mail, Telefon oder Ort. Vergleiche bei ähnlichen Namen die Adresse. Öffne eine bestehende Akte durch Klick auf die Zeile.",
    ),
    (
        "neu",
        (0, 0, 146, 89),
        "Neue Person erfassen",
        "Wähle «Neue:r Klient:in». Der Nachname ist erforderlich. Ergänze Vorname und über «Feld hinzufügen» weitere Angaben. Klicke unten auf «Speichern».",
    ),
    "Tipp|Die Person erscheint auch in den Kontakten. Prüfe nach dem Speichern Name, Geburtsdatum und Einsatzadresse, bevor du eine Verordnung hinterlegst.",
)

guide(
    5,
    "Status, Adresse und Zugang prüfen",
    "Spitex   /   Klient:innen   /   Verena Baumann   /   Akte",
    ("akte", (97, 0, 475, 314), [(372, 31, "l"), (236, 76, "r"), (166, 272, "r")]),
    (
        "Richtige Akte öffnen",
        "Vergleiche Name und Geburtsdatum. Prüfe oben rechts den Status. Sieh nach, ob offene Zuteilungen oder ein offener Bedarf angezeigt werden.",
    ),
    (
        "Zutritt beschreiben",
        "Klicke auf die Zeile für Zugang, Schlüsselsafe und Haustiere. Hinterlege nur die für den Einsatz benötigten Hinweise.",
    ),
    (
        "Stammdaten ergänzen",
        "Unter «Akte ergänzen» führt jeder Hinweis zum fehlenden Feld. Klicke auf einen Wert, ändere ihn und drücke Tab. Prüfe, ob er gespeichert wurde.",
    ),
    "Wichtig|Kontrolliere bei einem Statuswechsel auch die bereits geplanten Einsätze im Kalender. Prüfe bei jeder Übergabe die nächste Zuteilung.",
)

guide(
    5,
    "Fehlende Angaben in der Akte ergänzen",
    "Spitex   /   Klient:innen   /   Filter   /   Fehlende Versicherungsangaben",
    [
        ("luecken", (98, 31, 347, 146), [(229, 49, "u")], (44, 132, 486, 165)),
        ("check", None, [(113, 39, "r", 2)], (52, 304, 468, 62)),
        ("fehlend", (101, 148, 348, 194), [(168, 174, "r", 3)], (52, 376, 468, 87)),
    ],
    (
        "Offene Angaben suchen",
        "Öffne «Filter» und aktiviere «Fehlende Versicherungsangaben». Unter dem Namen steht, was fehlt. Öffne die passende Zeile.",
    ),
    (
        "Zur richtigen Stelle",
        "Unter «Akte ergänzen» zeigt die Leiste den Stand. Bei Verena sind sieben von acht Angaben erfasst. Wähle «Versichertennummer».",
    ),
    (
        "Speichern und prüfen",
        "Klicke auf das leere Feld, gib die Nummer ein und drücke Tab. Prüfe die Rückmeldung. Nach dem Speichern fällt die Lücke weg.",
    ),
    "Tipp|Mit «Ohne nächsten Einsatz» findest du aktive Personen ohne Folgetermin. Prüfe zuerst die Akte. Plane den nächsten Besuch, wenn die Betreuung weitergeht.",
)

compare(
    5,
    "Eine Angabe ändern oder kopieren",
    "Spitex   /   Klient:innen   /   Akte   /   Stammdaten",
    (
        "aenderung",
        (0, 82, 476, 205),
        "Direkt am Wert ändern",
        "Wähle die E-Mail-Adresse oder den Stift daneben. Korrigiere die Adresse. Drücke Tab oder klicke ausserhalb, um zu speichern. Bei einem Fehler korrigiere die Eingabe. Escape verwirft die Eingabe.",
    ),
    (
        "kopieren",
        (0, 82, 476, 205),
        "Den richtigen Wert übernehmen",
        "Fahre über die Zeile oder gehe mit Tab zum Kopiersymbol. Die zwei Blätter kopieren nur diesen Wert. Der Brief öffnet eine E-Mail. Bei zwei Nummern wählst du das Symbol direkt bei der gewünschten Nummer.",
    ),
    "Wichtig|Auch die Versichertennummer kannst du gezielt kopieren. Im Kontakt bleibt eine geschützte AHV-Nummer maskiert. Nur mit Leserecht kannst du sie über «Anzeigen» einblenden und anschliessend kopieren.",
)

guide(
    5,
    "Versicherung und Bezugspersonen verknüpfen",
    "Akte   /   Versicherung, Beziehungen und Dokumente",
    [
        ("versicherungskarte", None, [(144, 50, "r")], (69, 136, 436, 83)),
        ("bezug", None, [(138, 138, "r", 2)], (69, 229, 436, 144)),
        ("dokumentkarte", None, [(361, 54, "r", 3)], (69, 384, 436, 71)),
    ],
    (
        "Versicherung ergänzen",
        "Klappe «Versicherung» auf. Prüfe die Kasse, trage die Versichertennummer ein und kontrolliere die Abrechnungsart.",
    ),
    (
        "Beziehung hinzufügen",
        "Wähle «Beziehung hinzufügen». Verknüpfe den passenden Kontakt und ordne die Beziehung zu, etwa Hausärztin oder Bezugsperson.",
    ),
    (
        "Unterlagen ablegen",
        "Ziehe eine Datei in «Dokumente» oder klicke auf die Ablagefläche. Kontrolliere die Zuordnung zur Person und öffne die Datei zur Probe.",
    ),
    "Tipp|Bei einer falschen Verknüpfung findest du die Aktionen rechts neben dem Kontakt. Kontrolliere zusätzlich die verordnende Person auf der ärztlichen Verordnung.",
)


guide(
    6,
    "Die ärztliche Verordnung erfassen",
    "Spitex   /   Klient:innen   /   Akte   /   Ärztliche Verordnung",
    [
        ("verordnung", None, [(114, 56, "r")], (47, 136, 207, 324)),
        ("verordnung", (0, 102, 194, 146), [(159, 107, "u", 2)], (265, 165, 260, 83)),
        ("verordnung", (1, 148, 194, 258), [(162, 182, "r", 3)], (265, 275, 260, 169)),
    ],
    (
        "Verordnung öffnen",
        "Öffne «Verordnung erfassen» oder «Verordnung bearbeiten» in der richtigen Akte. Übernimm die ärztlichen Angaben aus dem Original.",
    ),
    (
        "Zeitraum abgleichen",
        "Prüfe «Gültig ab», «Gültig bis» und das Datum der Bedarfsabklärung. Nur gültige Vorgaben stehen beim jeweiligen Einsatz zur Auswahl.",
    ),
    (
        "Monatsbedarf eintragen",
        "Ergänze je Leistung Kategorie, Tätigkeit und Minuten pro Monat. Füge weitere Zeilen hinzu und klicke auf «Verordnung speichern».",
    ),
    "Achtung|Verordnete Monatsminuten und tatsächliche Minuten je Besuch stehen an unterschiedlichen Orten. Das Team erfasst die erbrachten Leistungen im jeweiligen Einsatz.",
)

compare(
    6,
    "Die nächste Verordnung rechtzeitig vorbereiten",
    "Spitex   /   Klient:innen   /   Akte   /   Ärztliche Verordnung   /   Folgeverordnung",
    (
        "frist",
        None,
        "Gültigkeit und verbleibende Tage",
        "Lies den Zeitraum und prüfe die verbleibenden Tage. Die zuständige Planung erhält bei Bedarf ab 30 Tagen vor Ablauf eine interne Meldung. Über die Glocke gelangt sie zur Verordnung.",
    ),
    (
        "folge",
        (1, 0, 194, 147),
        "Vorschlag am Original prüfen",
        "Bei Verena endet der bisherige Zeitraum am 28. Februar. Der neue Entwurf beginnt am 1. März. Prüfe Arzt, Leistungen und Minuten. Ergänze Enddatum und weitere Angaben aus dem neuen Dokument.",
    ),
    "Wichtig|«Folgeverordnung speichern» legt einen eigenen Zeitraum an. Frühere Einsätze behalten ihren Bezug zur bisherigen Verordnung. Schliesse den Entwurf, wenn die neue Grundlage noch fehlt.",
)

compare(
    6,
    "Welche Verordnungen laufen bald aus?",
    "Spitex   /   Klient:innen   /   Filter   /   Verordnung (aktive Fälle)",
    (
        "fristauswahl",
        (212, 53, 334, 148),
        "Nach Frist suchen",
        "Wähle «Endet innert 30 Tagen». Die Liste enthält aktive Fälle im gewählten Zeitfenster. Mit «Abgelaufen» und «Ohne Verordnung» prüfst du anschliessend die anderen Fälle getrennt.",
    ),
    (
        "kontrolle",
        (100, 57, 331, 190),
        "Bei der kürzesten Frist beginnen",
        "Am 23. November bleiben Giuseppe Brunner sieben Tage. Öffne die Zeile, prüfe das Enddatum und kläre, ob die Betreuung weitergeht. Entferne den Filter über das Kreuz, um wieder alle Personen zu sehen.",
    ),
    "Tipp|Prüfe zuerst, ob bereits eine anschliessende Verordnung vorliegt. Die interne Erinnerung geht an die zuständige Planung. Eine Anfrage an die Arztpraxis versendest du selbst.",
)

guide(
    6,
    "Medikation, Pflegeziele und Wunden nachführen",
    "Spitex   /   Klient:innen   /   Pflege",
    ("verlauf", (98, 0, 335, 190), [(317, 26, "l"), (319, 79, "l"), (319, 151, "l")]),
    (
        "Medikation nachsehen",
        "Öffne «Pflege». Prüfe bei «Medikation» die Tageszeiten und die Abgabe. Über den Stift öffnest du einen vorhandenen Eintrag.",
    ),
    (
        "Pflegeziel erfassen",
        "Wähle bei «Pflegeplanung» das Plus. Halte Ziel und Massnahmen fest. Öffne ein Ziel wieder, um den Stand nachzuführen.",
    ),
    (
        "Wunde dokumentieren",
        "Scrolle zu «Wunddokumentation». Öffne das Plus, erfasse den Befund und speichere. Prüfe die Zuordnung in der Akte.",
    ),
    "Gut zu wissen|Für einen neuen Eintrag in der «Pflegedokumentation» wechselst du zu «Akte». Abgesetzte Medikamente findest du unter «Abgesetzt» in der Ansicht «Pflege».",
)

compare(
    6,
    "Vitalwerte prüfen und Pflegebericht öffnen",
    "Klientenakte   /   Pflege   /   Vitalwerte und Verlauf",
    (
        "verlauf",
        (321, 0, 472, 180),
        "Messwerte im Verlauf lesen",
        "Wähle «Verlauf» für die Kurve oder «Tabelle» für Einzelwerte. «Vitalwerte erfassen» öffnet das Formular. Unter «Grenzwerte» kannst du die hinterlegten Grenzen prüfen.",
    ),
    (
        "pflege",
        (97, 0, 473, 162),
        "Bericht der richtigen Person abrufen",
        "Prüfe den Namen oben in der Akte. Klicke im Bereich «Pflege» rechts auf «Pflegebericht (PDF)». Prüfe die enthaltenen Angaben, bevor du den Bericht ablegst oder weitergibst.",
    ),
    "Tipp|Für die Erfassung unterwegs reicht der direkte Einstieg «Vitalwerte» beim Einsatz. Die Akte bündelt die Einträge für den späteren Überblick.",
)

guide(
    7,
    "Einen einzelnen Besuch planen",
    "Spitex   /   Klient:innen   /   Akte   /   Einsatzplanung   /   Einsatz planen",
    ("einmal", None, [(140, 61, "r"), (449, 148, "l"), (138, 212, "ru")]),
    (
        "Besuch beschreiben",
        "Trage die Tätigkeit ein. Wähle Datum, Beginn und Dauer in Minuten. Hier beginnt die Begleitung am 23. November um 09 Uhr.",
    ),
    (
        "Wiederholen ausschalten",
        "Für einen einzelnen Besuch bleibt der Schalter aus. Unter «Notizen und Ankunftsfenster» kannst du zusätzliche Angaben einblenden.",
    ),
    (
        "Offenen Einsatz anlegen",
        "Klicke auf «Offenen Einsatz anlegen». Wechsel danach im Kalender zu «Spitex» und «Team» und teile den Besuch einer Person zu.",
    ),
    "Tipp|Einzelbesuch oder Serie? Erst wenn du «Wiederholen» einschaltest, erscheinen Abstand, Einheit, Enddatum und Vorschau.",
)

special(
    7,
    "Einmal, alle drei Tage oder an festen Wochentagen?",
    "Gleicher Start am Montag, 23. November 2026   /   Die farbigen Felder zeigen die Einsatztage bis 20. Dezember.",
    "patterns",
    "Gut zu wissen|Für jeden zweiten, vierten oder achten Tag änderst du nur die Zahl im Feld «Abstand». Für feste Wochentage wählst du «Wochen» und markierst die gewünschten Tage.",
)

guide(
    7,
    "Eine Serie im gleichen Rhythmus fortsetzen",
    "Akte   /   Einsatzplanung   /   Wiederholen   /   Tage oder Wochen",
    [
        ("serie", None, [(178, 48, "r"), (328, 58, "l")], (46, 139, 483, 76)),
        ("weiter", (1, 78, 376, 290), [(185, 259, "d", 3)], (46, 227, 483, 230)),
    ],
    (
        "Ersten Zeitraum anlegen",
        "Schalte «Wiederholen» ein. Prüfe Abstand, Einheit, «Planen bis» und die nächsten Daten. Lege die angezeigte Anzahl offener Einsätze an.",
    ),
    (
        "Serie fortsetzen",
        "Wähle bei der bestehenden Serie «Nächsten Zeitraum planen». Bei drei Tagen Abstand folgt auf den 20. Dezember der 23. Dezember.",
    ),
    (
        "Vorschau kontrollieren",
        "Prüfe Start, Enddatum und Anzahl, bevor du erneut anlegst. Teile auch die neuen Besuche im Kalender zu und prüfe die Freigabe jeder Woche.",
    ),
    "Wichtig|Pro Zeitraum sind höchstens 93 Tage möglich. Wenn du einen einzelnen Besuch verschiebst, prüfe die übrigen Termine der Serie separat. Der ursprüngliche Rhythmus bleibt für die Fortsetzung massgebend.",
)

guide(
    8,
    "Im Tourenplan offene Einsätze zuteilen",
    "Kalender   /   Spitex   /   Team",
    ("tour", (96, 0, 475, 265), [(331, 16, "d"), (116, 159, "l"), (345, 178, "l")]),
    (
        "Tag und Team wählen",
        "Öffne «Team». Wähle die Woche und den Tag. Die Zahl neben einem Wochentag zeigt den offenen Bedarf. Prüfe den Personenfilter rechts.",
    ),
    (
        "Person zuweisen",
        "Suche den offenen Besuch links. «Zuweisen» öffnet die Personen neben dem Plan (Seite 31). Alternativ ziehst du den Besuch in eine Zeile zur gewünschten Zeit.",
    ),
    (
        "Besuch verschieben",
        "Ziehe den Block zur neuen Uhrzeit oder zu einer anderen Person. Kontrolliere Name, Start, Dauer und mögliche Überschneidungen.",
    ),
    "Achtung|Das Ankunftsfenster dient als Orientierung. Du kannst einen Einsatz auch ausserhalb ablegen. Prüfe die Vorschau und informiere die betroffenen Personen, wenn sich die Ankunft ändert.",
)

compare(
    8,
    "Tagesplan drucken und Einsatzzeiten ausgeben",
    "Kalender   /   Team   /   Weitere Optionen   /   Drucken / Exportieren",
    (
        "tagesplan",
        (0, 58, 354, 327),
        "Tourenplan für einen Tag",
        "Prüfe oben die Tagessumme. Am Dienstag sind 20 Einsätze mit 15 Std. 30 Min. geplant, davon vier offen. Wähle «Tourenplan», «Tag» und die Personen. Öffne «PDF herunterladen» und prüfe den Ausdruck.",
    ),
    (
        "personalauszug",
        (0, 151, 282, 327),
        "Excel für zwei Personen",
        "Deaktiviere «Alle Mitarbeitenden». Wähle Fatma, Daniel und KW 48. Klicke «Excel herunterladen». Das zweite Blatt «Vergleich pro Person» zeigt Anzahl und Minuten. Die Vorlage bestimmt die PDF-Ausgabe.",
    ),
    "Wichtig|Der Tourenplan kann Adressen und Notizen enthalten. Für Klientinnen und Klienten gibt es «Einsatzplan für Klienten» ohne interne Notizen. Prüfe vor der Weitergabe die Person und das Datum.",
)

compare(
    8,
    "Den Tagesplan verteilen und die Woche prüfen",
    "Kalender   /   Spitex   /   Team   /   Weitere Optionen",
    (
        "auto",
        (97, 22, 476, 220),
        "Automatisch zuweisen",
        "«Automatisch zuweisen» verteilt mehrere Besuche und kann die Startzeiten verschieben. Prüfe Zeiten und Dienste. Für einen einzelnen Besuch zur festen Uhrzeit nutzt du «Zuweisen» (Seite 31).",
    ),
    (
        "last",
        (0, 0, 219, 145),
        "Wochenauslastung vergleichen",
        "Öffne «Weitere Optionen» und wähle «Wochenauslastung». Vergleiche in der Entwurfswoche 49 geplante Zeit und Sollzeit. Prüfe auffällige Tage und das Pensum der jeweiligen Person.",
    ),
    "Tipp|Ein freier Platz im Kalender allein sagt wenig über den Dienst aus. Prüfe unter «Kapazität» die bestätigten Arbeitsfenster, bevor du die Woche freigibst.",
)

compare(
    8,
    "Arbeitsfenster für die Woche bestätigen",
    "Kalender   /   Team   /   Weitere Optionen   /   Wochenauslastung   /   Kapazität",
    (
        "arbeitsfenster",
        (0, 0, 235, 180),
        "Die Vorwoche als Vorlage",
        "Öffne in KW 48 bei der Person «Arbeitsfenster». «Vorwoche übernehmen» ergänzt leere Tage. Bereits erfasste Tage bleiben erhalten. Prüfe Beginn und Ende jedes Dienstes und speichere die Woche.",
    ),
    (
        "kapazitaet",
        (0, 0, 219, 163),
        "Restzeit und freie Zeit unterscheiden",
        "Am Dienstag bleiben von 8 Std. 24 Min. Soll nach einem Termin von 45 Minuten noch 7 Std. 39 Min. übrig. Als freie Zeit ist nur das bestätigte Fenster von 07.30 bis 12.00 Uhr ausgewiesen.",
    ),
    "Wichtig|Ein leerer Tag bleibt ungeklärt. Für einen geteilten Dienst fügst du über das Plus ein zweites Fenster hinzu. Bei einer parallelen Änderung lade die aktuellen Zeiten und prüfe sie vor der nächsten Eingabe.",
)

compare(
    8,
    "Für einen offenen Einsatz eine Person auswählen",
    "Kalender   /   Team   /   Offene Einsätze   /   Zuweisen",
    (
        "auswahlperson",
        (0, 0, 177, 180),
        "Wer hat durchgehend Zeit?",
        "Wähle beim Besuch von Margrit Fischer «Zuweisen». Unter «Empfohlen» steht, wer ab 08.00 Uhr in bestätigten Arbeitsfenstern frei ist. Unter dem Namen siehst du die geplante Zeit des Tages. Prüfe Fahrzeit und Qualifikation selbst.",
    ),
    (
        "zugeteilt",
        (238, 83, 408, 168),
        "Den Einsatz bestätigen",
        "Zeige auf eine Person, dann erscheint der Besuch in ihrer Zeile. «Zuweisen» neben dem Namen speichert. Der Besuch bleibt auf 08.00 Uhr, von vier offenen Einsätzen bleiben drei. Mit Ctrl und Mausrad vergrösserst du die Zeitachse.",
    ),
    "Wichtig|Fehlt eine Empfehlung, prüfe zuerst die Arbeitsfenster. «Serie» wiederholt die Zuweisung an festen Wochentagen. Tage ohne freie Zeit oder bestätigte Arbeitsfenster bleiben offen.",
)

compare(
    9,
    "Was sieht die Pflege vor und nach der Freigabe?",
    "Kalender   /   Spitex   /   Team   /   Wochenstatus",
    (
        "entwurf",
        (1, 24, 263, 131),
        "Vorher   /   Entwurf",
        "Die Planung kann die Woche bearbeiten. Die Pflege sieht diese Woche noch nicht. Klicke auf «Entwurf», dann auf «Woche freigeben». Kontrolliere die Zahlen im Dialog und bestätige.",
    ),
    (
        "sichtbar",
        (1, 24, 263, 131),
        "Nachher   /   Freigegeben",
        "Jede Pflegeperson sieht ihre zugeteilten Einsätze. Änderungen werden nach dem Abgleich sichtbar. Für eine Überarbeitung öffnest du «Freigegeben» und wählst «Freigabe entziehen».",
    ),
    "Wichtig|Die Freigabe betrifft die ganze Kalenderwoche. Offene Einsätze bleiben für die Pflege unsichtbar. Nach einem Entzug die Woche erneut prüfen und wieder freigeben.",
)

guide(
    9,
    "Drei offene Einsätze trotz Freigabe",
    "Kalender   /   Spitex   /   Team   /   Woche freigeben",
    ("freigabe", (0, 2, 475, 191), [(167, 26, "r"), (382, 95, "r"), (315, 161, "lu")]),
    (
        "Woche prüfen",
        "Im Beispiel steht im Titel KW 49. Gleiche die Kalenderwoche mit dem gewünschten Datum ab, bevor du bestätigst.",
    ),
    (
        "Zahlen richtig lesen",
        "71 zugeteilte Einsätze werden für vier Mitarbeitende sichtbar. Drei weitere bleiben offen. Auch bei freigegebener Woche brauchen sie eine Person.",
    ),
    (
        "Bewusst entscheiden",
        "Wähle «Abbrechen», um zuerst Lücken zu schliessen, oder bestätige «Woche freigeben». Kontrolliere danach den Status am Wochenkopf.",
    ),
    "Tipp|Bitte eine Pflegeperson, die eigene Liste nach dem Abgleich zu öffnen. Prüft den ersten Besuch gemeinsam. Offene Besuche findest du weiterhin im Tourenplan.",
)

compare(
    9,
    "Kurzfristiger Ausfall – wer übernimmt die Morgenpflege?",
    "Kalender   /   Team   /   Offene Einsätze   /   Zuweisen   /   Springer-Reserve",
    (
        "reserve",
        None,
        "Die Reihenfolge festlegen",
        "Eine Mitarbeiterin fällt aus. Verschiebe den betroffenen Besuch zu «Offene Einsätze». Wähle «Zuweisen», «Springer-Reserve» und «Reserve festlegen». Füge Daniel und Ruth hinzu, ordne sie mit den Pfeilen und speichere.",
    ),
    (
        "absage",
        None,
        "Absage und Übernahme bestätigen",
        "Daniel kann nicht. Wähle «Absage erfassen» und bestätige. Jetzt steht Ruth an erster Stelle. Sobald sie zusagt, wähle «Übernahme bestätigen». Prüfe die Zuteilung im Tagesplan.",
    ),
    "Achtung|Eine Person auf der Reserveliste hat den Einsatz noch nicht übernommen. Sagt auch die letzte Person ab, prüfe die offene Zuteilung und organisiere eine neue Besetzung.",
)


special(
    10,
    "So findet die Pflegeperson den nächsten Besuch",
    "Mobiler Browser   /   Kalender   /   Spitex   /   Liste   /   Nur meine",
    "visits",
    "Tipp|In der Rolle «Spitex-Pflege» ist die eigene Liste voreingestellt. Fehlt ein Besuch, prüfe als Leitung Datum, Zuteilung und Wochenfreigabe. Warte anschliessend auf den Abgleich.",
)

special(
    10,
    "Leistungen und Vitalwerte beim Besuch erfassen",
    "Mobiler Browser   /   Eigener Einsatz   /   Leistungen oder Vitalwerte",
    "capture",
    "Achtung|Prüfe vor jeder Eingabe Name, Tag und Uhrzeit. Die Auswahl im Beispiel stammt aus der Demo. Bestätige nur die tatsächlich erbrachten Leistungen.",
)

guide(
    10,
    "Einen fehlenden Pflegebericht nachtragen",
    "Spitex   /   Leistungen   /   Einsätze ohne Pflegebericht",
    [
        ("berichte", (99, 58, 470, 108), [(411, 92, "l")], (40, 137, 495, 70)),
        (
            "nachtrag",
            (0, 0, 170, 160),
            [(116, 121, "l", 2), (110, 149, "l", 3)],
            (129, 219, 316, 242),
        ),
    ],
    (
        "Den Besuch finden",
        "Öffne «Einsätze ohne Pflegebericht». Vergleiche Person, Tag, Uhrzeit und Zuständigkeit. Wähle «Bericht erfassen».",
    ),
    (
        "Nachtrag zuordnen",
        "Im Beispiel gehört der Besuch vom 9. November um 07.45 Uhr zu Mia Frei. Über «Textbaustein» kannst du eine Gliederung einfügen.",
    ),
    (
        "Bericht abschliessen",
        "Ergänze die tatsächlichen Beobachtungen und lies den Text noch einmal. Nach «Bericht speichern» bleibt der Eintrag unveränderlich.",
    ),
    "Wichtig|Das Erledigen einer Erinnerung ersetzt den Bericht nicht. Prüfe «Fehlende Leistungsnachweise» separat, damit auch die Zeit dem Besuch zugeordnet ist.",
)

guide(
    11,
    "Arbeitszeit erfassen und die Woche einreichen",
    "Zeiterfassung   /   Meine Zeit",
    ("zeit", (97, 0, 475, 267), [(192, 75, "u"), (395, 34, "l"), (201, 252, "r")]),
    (
        "Arbeitszeit stempeln",
        "Wähle bei Arbeitsbeginn «Einstempeln». Nutze «Pause» und danach «Weiterarbeiten». Wähle zum Schluss «Ausstempeln».",
    ),
    (
        "Tag kontrollieren",
        "Öffne einen Tag links und prüfe die Tagesart, etwa Arbeitstag oder Ferien. Ergänze fehlende Zeiten über «Zeitblock nachtragen» und Spesen über «Hinzufügen».",
    ),
    (
        "Woche abgeben",
        "Vergleiche Ist und Soll. Kläre fehlende Zeiten und Pausenhinweise. Wähle «Woche einreichen», sobald die Einträge stimmen.",
    ),
    "Gut zu wissen|Ein geplanter Einsatz ist noch kein Arbeitszeitblock. Die Stempeluhr erfasst persönliche Arbeitszeit. Die Leistungen der Klientin werden separat im Einsatz dokumentiert.",
)

compare(
    11,
    "Tage ohne Arbeitszeit klären",
    "Zeiterfassung   /   Team   /   Woche wählen   /   Zeiten prüfen",
    (
        "fehlt",
        (101, 28, 247, 142),
        "Fehlende Zeiten suchen",
        "Das Beispiel zeigt die Sicht vom Donnerstag. Öffne «Zeiten prüfen», falls Hinweise vorliegen. Filtere nach einer Person. Am Montag fehlen bei Besi Einträge bei einer Sollzeit von 8 Std. 24 Min.",
    ),
    (
        "zeitdetail",
        (311, 0, 476, 147),
        "Zum betroffenen Tag wechseln",
        "Wähle die Zeile. Im Seitenfenster ist der Montag markiert. Kläre mit der Person, ob eine Abwesenheit, ein fehlender Eintrag oder eine laufende Zeit die Ursache ist. Prüfe den Tag nach der Korrektur erneut.",
    ),
    "Gut zu wissen|Auch unter «Meine Zeit» gibt es «Zeiten prüfen». Die hinterlegte Sollzeit ist eine Orientierung. Trage nur die tatsächlich geleistete Arbeitszeit nach.",
)

guide(
    11,
    "Die eingereichten Wochen des Teams prüfen",
    "Zeiterfassung   /   Team",
    ("teamzeit", (97, 0, 475, 217), [(307, 38, "u"), (189, 116, "r"), (436, 140, "l")]),
    (
        "Woche einstellen",
        "Wähle mit den Pfeilen die richtige Kalenderwoche. Filtere auf «Eingereicht» oder prüfe die Zeilen mit Hinweisen.",
    ),
    (
        "Tagesdetails ansehen",
        "Öffne die Zeile einer Person. Vergleiche Ist, Saldo und Tagesblöcke. Kläre Pausen, Spesen oder fehlende Einträge mit der Person.",
    ),
    (
        "Freigeben oder zurückgeben",
        "Wähle «Freigeben», wenn die Woche stimmt. Bei Abweichungen wähle «Zurückgeben» und lass die korrigierte Woche erneut einreichen.",
    ),
    "Achtung|«Alle eingereichten freigeben» betrifft mehrere Personen. Prüfe die Einträge einzeln, bevor du diese Funktion nutzt. Die Freigabe der Arbeitszeit ist unabhängig von der Freigabe im Kalender.",
)

compare(
    11,
    "Ferienkonto prüfen und Lohndaten exportieren",
    "Zeiterfassung   /   Konten und Team   /   Lohnexport",
    (
        "konten",
        (98, 1, 475, 224),
        "Saldo und Ferien abgleichen",
        "«Konten» zeigt dein Zeitkonto, Ferien und Feiertage. Für eine andere Person öffnest du unter «Team» die Tagesdetails. Prüfe unten Ferienanspruch, Übertrag und Startdatum. Speichere Änderungen am Konto.",
    ),
    (
        "lohn",
        (0, 0, 291, 224),
        "Freigegebene Wochen ausgeben",
        "Wähle in «Team» den «Lohnexport». Stelle den Monat ein, wähle die Spalten und prüfe die Vorschau. Über «CSV herunterladen» erhältst du die Datei für das Lohnprogramm.",
    ),
    "Wichtig|Im November sind bei Ruth Gerber bereits 43 Std. 05 Min. freigegeben. Weitere Wochen können noch offen sein. Kontrolliere die Warnung über der Vorschau und beachte die Dezimalstunden in der CSV-Datei.",
)

guide(
    11,
    "Einsatzzeit und erfasste Zeit vergleichen",
    "Spitex   /   Zeiterfassung",
    ("vergleich", (97, 0, 474, 197), [(169, 50, "u"), (245, 49, "u"), (393, 85, "r")]),
    (
        "Person und Datum suchen",
        "Öffne «Zeiterfassung» innerhalb von «Spitex». Lies Datum und Person in derselben Zeile, damit du die richtigen Werte vergleichst.",
    ),
    (
        "Geplant und gearbeitet",
        "Vergleiche die Spalten und lies die Beschreibung. Im Beispiel enthält die Arbeitszeit auch Wegzeit. Kläre auffällige Differenzen im Tagesplan.",
    ),
    (
        "Zeit eintragen",
        "Für einen eigenen Eintrag prüfst du rechts das Datum. Erfasse Minuten und eine passende Beschreibung. Wähle «Speichern» und prüfe die Zeile.",
    ),
    "Tipp|Für Stempeluhr, Ferien und Wochenfreigabe nutze «Zeiterfassung» in der Hauptnavigation. Für die Monatsprüfung der Pflegeleistungen gehe zu «Spitex › Leistungen».",
)

guide(
    12,
    "Die Leistungen eines Monats kontrollieren",
    "Spitex   /   Leistungen   /   Monat wählen",
    ("monat", (97, 0, 475, 255), [(183, 50, "r"), (228, 142, "r"), (321, 225, "r")]),
    (
        "Monat wählen",
        "Wähle den Monat und «Offen». Prüfe zuerst die Einsätze ohne Pflegebericht oder Leistungsnachweis. Mit «XLSX» erhältst du die Übersicht.",
    ),
    (
        "Kategorien lesen",
        "Öffne «Stunden und Beträge je KLV-Kategorie». A steht für Abklärung und Beratung, B für Untersuchung und Behandlung, C für Grundpflege.",
    ),
    (
        "Abweichung klären",
        "Vergleiche «Verordnet» und «Erfasst». Bei «Einsätze prüfen» siehst du die Besuche. Bei mehr als 5 % Überschreitung brauchst du eine Begründung.",
    ),
    "Wichtig|Im selben Monat zählt jede genutzte Verordnung einmal mit dem vollen Kontingent, auch für einen Teilmonat. Bei zwei Verordnungen mit 60 und 120 Minuten der Kategorie B ergibt das 180 Minuten.",
)

guide(
    12,
    "Restminuten je Kategorie richtig lesen",
    "Spitex   /   Leistungen   /   Offen   /   Rest",
    [
        ("verbrauch", (296, 39, 472, 64), [(378, 56, "d")], (49, 136, 470, 58)),
        ("verbrauch", (100, 221, 472, 286), [(287, 240, "l", 2)], (49, 213, 470, 82)),
        ("nachweise", (100, 79, 471, 144), [(408, 108, "l", 3)], (49, 321, 470, 85)),
    ],
    (
        "Offene Fälle anzeigen",
        "Wähle Monat und «Offen». «XLSX» exportiert die gefilterten Fälle. Prüfe vor dem Export den Filter, die Fallzahl und den Monat.",
    ),
    (
        "Gesamtwert aufklappen",
        "Bei David Hofer sind insgesamt 20 Min. übrig. Klicke auf den Rest. Bei C sind 250 von 180 Min. erfasst. Diese Kategorie ist um 70 Min. überschritten.",
    ),
    (
        "Nachweise prüfen",
        "Öffne «Fehlende Leistungsnachweise». Über «Leistungen erfassen» gelangst du zum Besuch. Kläre fehlende Zeiten vor dem Monatsabschluss.",
    ),
    "Wichtig|Die Markierungen bei 80, 90 und 100 Prozent beziehen sich auf die jeweilige Kategorie. Vergleiche A, B und C einzeln mit der Verordnung. Ein positiver Gesamtrest kann eine Überschreitung verdecken.",
)

compare(
    12,
    "Den Monat für eine oder mehrere Personen abschliessen",
    "Spitex   /   Leistungen   /   Zeilen auswählen   /   Ausgewählte abschliessen",
    (
        "abschluss",
        None,
        "Auswahl und Begründung prüfen",
        "Markiere eine oder mehrere Personen. Bei mehr als 5 % Überschreitung oder fehlender Verordnung verlangt CLinks eine Begründung. Sie gilt für alle markierten Fälle mit Begründungspflicht. Bestätige die Auswahl.",
    ),
    (
        "fertig",
        (251, 171, 474, 258),
        "Abschluss kontrollieren oder korrigieren",
        "Prüfe jede Zeile auf «Abgeschlossen». Für eine Korrektur öffnest du mit der nötigen Berechtigung das Menü der Person und wählst «Wiedereröffnen». Korrigiere die Leistungen und schliesse erneut ab.",
    ),
    "Achtung|Gruppiere nur Fälle mit demselben Grund. Der Abschluss sperrt Änderungen an den Leistungen. Öffne für die Rechnung «Noch zu verrechnen» auf der Startseite.",
)

guide(
    13,
    "Offene Einsätze für die Rechnung auswählen",
    "Start   /   Hinweise   /   Noch zu verrechnen   /   Einsätze prüfen",
    [
        ("pruefen", (0, 0, 262, 72), [(91, 54, "r")], (52, 134, 468, 94)),
        ("auswahl", (117, 47, 453, 106), [(199, 83, "r", 2)], (52, 247, 468, 83)),
        ("auswahl", (117, 242, 453, 314), [(394, 305, "l", 3)], (52, 352, 468, 101)),
    ],
    (
        "Offene Leistungen ansehen",
        "Klappe den Namen auf. Bei Lea Wyss sind sieben Einsätze offen. Wähle «Einsätze prüfen». Das Öffnen legt noch keine Rechnung an.",
    ),
    (
        "Auswahl kontrollieren",
        "Für fünf Einsätze sind 180 Minuten belegt. Bei zwei weiteren fehlt der Nachweis. Markiere nur geprüfte Zeilen. Hier ist eine Morgenpflege ausgewählt.",
    ),
    (
        "Entwurf prüfen",
        "«Entwurf prüfen (1)» übernimmt die ausgewählte Leistung in die Vorschau. Kontrolliere Empfänger, Positionen und den geschätzten Preis.",
    ),
    "Gut zu wissen|Beim Speichern reserviert der Entwurf die gewählten Einsätze. Der Umsatz steigt erst beim Stellen der Rechnung. Der Zahlungseingang senkt später die offene Forderung.",
)

guide(
    13,
    "Eine Rechnung mit QR-Zahlteil vorbereiten",
    "Finanzen   /   Rechnungen   /   Neue Rechnung",
    (
        "entwurfrechnung",
        (97, 0, 474, 279),
        [(361, 59, "l"), (357, 212, "l"), (325, 12, "d")],
    ),
    (
        "Empfänger und Zeit prüfen",
        "Wähle den Kontakt und prüfe Rechnungsdatum und Zahlungsfrist. Öffne «Leistungszeitraum bearbeiten» und gib den Zeitraum ein.",
    ),
    (
        "Positionen erfassen",
        "Häufige Positionen hängen vom Empfänger ab. Klicke auf einen passenden Vorschlag und prüfe Menge, Preis, MWST und Total.",
    ),
    (
        "PDF vor dem Stellen prüfen",
        "Kontrolliere in der PDF-Vorschau Adresse, Betrag, IBAN und Zahlteil. Speichere bei Bedarf als Entwurf. Wähle erst nach der Prüfung «Rechnung stellen».",
    ),
    "Wichtig|Die Abbildung zeigt eine frei erfasste Beispielposition. Preise und MWST im Bild sind Demowerte. Prüfe nach dem Stellen den Versandstatus und verwende «Senden» oder «Drucken / PDF» nach Bedarf.",
)

guide(
    13,
    "Die Rechnung mit dem längsten Verzug finden",
    "Finanzen   /   Rechnungen   /   Fällig · Verzug",
    ("verzug", (98, 37, 475, 194), [(341, 60, "r"), (284, 125, "r"), (379, 145, "rd")]),
    (
        "Offene Beträge einordnen",
        "Die Übersicht trennt alle offenen Forderungen vom überfälligen Anteil. Prüfe die Liste und die aktiven Filter darunter.",
    ),
    (
        "Nach Verzug sortieren",
        "Wähle «Fällig · Verzug». Ein weiterer Klick dreht die Sortierung um. Auf dem Handy wählst du die Reihenfolge über das Sortierfeld.",
    ),
    (
        "Teilzahlung erkennen",
        "Bei Margrit Fischer ist die Rechnung seit 276 Tagen fällig. Von CHF 801.30 sind noch CHF 400.65 offen. Öffne die Zeile und prüfe die bisherigen Zahlungen.",
    ),
    "Achtung|Die Sortierung verschickt keine Mahnung. Kläre zuerst, ob die Zahlung inzwischen eingegangen ist, und kontrolliere die bisherige Mahnstufe.",
)

compare(
    13,
    "Zahlungen abgleichen und Mahnungen prüfen",
    "Finanzen   /   Zahlungseingang und Rechnungen",
    (
        "zahlung",
        (97, 0, 323, 144),
        "Bankdatei einlesen",
        "Öffne «Zahlungseingang» und wähle die Datei aus dem E-Banking. Prüfe den Import. Ordne verbleibende Gutschriften nach Betrag, Name und passender Rechnung zu.",
    ),
    (
        "mahnung",
        (234, 14, 471, 158),
        "Offene Rechnung kontrollieren",
        "Öffne unter «Rechnungen» einen fälligen Eintrag. Erfasse einen noch fehlenden Eingang über «Zahlung erfassen». Ist der Betrag weiterhin offen, prüfe Frist und Mahnstufe vor «1. Mahnung senden».",
    ),
    "Achtung|Kontrolliere bei Teilzahlungen den offenen Rest. Prüfe vor einer manuellen Erfassung, ob der Bankimport die Zahlung bereits zugeordnet hat.",
)

compare(
    13,
    "Ausgaben erfassen und die Buchhaltung lesen",
    "Finanzen   /   Ausgaben und Buchhaltung",
    (
        "spesen",
        (97, 0, 474, 206),
        "Ausgabe mit Beleg prüfen",
        "Wähle «Neue Ausgabe». Erfasse Datum, Beschreibung, Kategorie und Betrag anhand des Belegs. Prüfe nach dem Speichern über die Filter, welche Ausgaben noch offen und welche verbucht sind.",
    ),
    (
        "buch",
        (97, 0, 474, 211),
        "Geldbewegungen einordnen",
        "Öffne «Buchhaltung». Vergleiche Zahlungseingänge, Ausgaben und Ergebnis. Unter dem Diagramm kannst du die Wertetabelle öffnen. Prüfe die Ausgaben nach Kategorie.",
    ),
    "Gut zu wissen|Die Buchhaltung zeigt Zahlungseingänge. «Auswertungen» zeigt auch Umsatz aus gestellten Rechnungen. Bei offenen Rechnungen können sich diese Werte unterscheiden.",
)


guide(
    14,
    "Aufgaben verteilen und nachverfolgen",
    "Kalender   /   Board   /   Aufgaben",
    ("aufgaben", (97, 0, 475, 222), [(374, 14, "l"), (428, 14, "d"), (246, 112, "u")]),
    (
        "Board öffnen",
        "Wähle «Board» und schalte «Aufgaben» ein. Blende für eine klare Sicht bei Bedarf «Termine» aus. Prüfe den Filter «Nur meine».",
    ),
    (
        "Auftrag erfassen",
        "Wähle «Neue Aufgabe». Benenne den Auftrag konkret, etwa «Offene Verordnungen prüfen». Ergänze verantwortliche Person, Fälligkeit und Priorität.",
    ),
    (
        "Fortschritt verfolgen",
        "Ziehe die Karte in die passende Spalte. Filtere nach Priorität oder suche nach dem Titel. Öffne die Karte, um Details zu prüfen und die Aufgabe abzuschliessen.",
    ),
    "Tipp|Vereinbare mit dem Team, wer offene Aufgaben am Tagesende prüft. Eine Zuweisung im Aufgabenboard ersetzt keine Einsatzplanung im Kalender.",
)

compare(
    14,
    "Meldung oder persönliche Aufgabe?",
    "Benachrichtigungen   /   Kalender   /   Board   /   Aufgaben",
    (
        "meldung",
        (99, 2, 270, 62),
        "Frist für die Planung",
        "Die Glocke meldet eine auslaufende Verordnung ohne Angaben zur Person. Öffne die Meldung, um die Akte zu prüfen. Hat jemand inzwischen die Folgeverordnung hinterlegt, kann der Hinweis bereits erledigt sein.",
    ),
    (
        "erinnerung",
        (0, 25, 222, 128),
        "Aufgabe für die zuständige Person",
        "Fehlt 24 Stunden nach dem abgeschlossenen Einsatz der Pflegebericht, kann «Dokumentation ergänzen» erscheinen. Diese Aufgabe ist persönlich. «Zugehörigen Einsatz öffnen» führt zum richtigen Besuch.",
    ),
    "Wichtig|«Erinnerung erledigen» schliesst die Aufgabe. Der Pflegebericht muss separat erfasst werden. Die Leitung prüft fehlende Berichte unter «Spitex › Leistungen». Die beiden Beispiele zeigen simulierte interne Meldungen.",
)

compare(
    14,
    "Nachrichten lesen und Benachrichtigungen steuern",
    "Mail   /   Postfach     ·     Einstellungen   /   Profil   /   Benachrichtigungen",
    (
        "post",
        (97, 0, 474, 203),
        "Postfach bearbeiten",
        "Öffne eine Nachricht im Posteingang. Für eine neue Nachricht wählst du «Neue Mail». Prüfe Absender, Empfänger und Anhänge vor dem Senden. Kontrolliere danach «Gesendet».",
    ),
    (
        "profil",
        (184, 143, 471, 226),
        "Meldungen gezielt einstellen",
        "Wähle im Profil die Glocke im Arbeitsbereich, E-Mail und bei eingerichteter App auch Push. Prüfe die Häufigkeit der Zusammenfassung. Über die Glocke öffnest du die Benachrichtigungen.",
    ),
    "Tipp|Bei ausbleibenden Meldungen kontrolliere zuerst den Arbeitsbereich, dann die Profileinstellungen und bei Push zusätzlich die Mitteilungsfreigabe auf dem Handy.",
)

special(
    14,
    "Eine Übergabe beim richtigen Einsatz hinterlassen",
    "Mobile App   /   Teamchat oder Einsatz   /   Übergabe   /   Beispiel aus dem Prototyp",
    "handoff",
    "Wichtig|Der Chat benötigt eine Verbindung. Prüfe vor dem Senden die Unterhaltung und den Einsatz. Halte Angaben, die in die Pflegedokumentation gehören, zusätzlich in der Akte fest.",
)

guide(
    14,
    "Dokumente finden und richtig ablegen",
    "Dokumente   /   Alle Dateien oder Mit Kontakten verknüpft",
    (
        "dokumente",
        (96, 0, 474, 203),
        [(161, 108, "r"), (443, 13, "d"), (316, 152, "u")],
    ),
    (
        "Ablage wählen",
        "Öffne links den Ordner oder filtere auf «Mit Kontakten verknüpft». Über «Neuer Ordner» kannst du einen weiteren Ablageort anlegen.",
    ),
    (
        "Datei hinzufügen",
        "Wähle «Hochladen» oder «Scannen». Alternativ ziehst du die Datei in die Ablagefläche. Warte, bis die Übertragung abgeschlossen ist.",
    ),
    (
        "Datei kontrollieren",
        "Öffne die Datei für die Vorschau. Prüfe die verknüpfte Person. Über die Dateidetails findest du vorhandene Versionen. Gelöschte Dateien suchst du im Papierkorb.",
    ),
    "Tipp|Wenn die Datei zu einer Person gehört, kannst du sie direkt in der Akte unter «Dokumente» ablegen. Öffne die Datei nach einer Wiederherstellung erneut und prüfe die Version.",
)

compare(
    14,
    "Einen Pflegevertrag zur Unterschrift vorbereiten",
    "Klientenakte   /   Verträge   /   Vertrag erstellen",
    (
        "vorlage",
        (0, 0, 324, 170),
        "Die passende Vorlage wählen",
        "Wähle «Pflegevertrag» und dann «Weiter». Mit «Aufnahmepaket» kannst du mehrere Dokumente vorbereiten. Eigene Vorlagen findest du unter «Verträge & Vorlagen».",
    ),
    (
        "versand",
        (1, 140, 324, 327),
        "Text, Empfänger und Versand prüfen",
        "Ergänze die Pflichtfelder und lies den Vertrag. Prüfe die Angaben nochmals. Wähle den Signaturlink, den E-Mail-Versand oder die Unterschrift am Empfang. Gib den Vertrag erst danach frei.",
    ),
    "Gut zu wissen|Prüfe unter «Verträge & Vorlagen» den Stand der Unterschriften. Nach dem vollständigen Abschluss kannst du das versiegelte PDF in der Akte öffnen und herunterladen.",
)

guide(
    15,
    "Umsatz, Auslastung und offene Beträge prüfen",
    "Auswertungen   /   Zeitraum wählen   /   Export",
    ("zahlen", (97, 0, 475, 282), [(294, 49, "u"), (196, 81, "l"), (450, 48, "d")]),
    (
        "Zeitraum wählen",
        "Wähle Woche, Monat, Quartal oder Jahr. Offene Debitoren zeigen immer den heutigen Stand aus allen Zeiträumen.",
    ),
    (
        "Auffälligkeiten prüfen",
        "Klicke auf eine Kennzahl, um die Belege, Zeiten oder Termine zu sehen. «Zur Übersicht» behält deinen Zeitraum bei.",
    ),
    (
        "Excel-Datei ausgeben",
        "Prüfe den Zeitraum ein letztes Mal. Wähle «Export» und öffne die XLSX-Datei. Vergleiche eine Kennzahl mit der Anzeige in CLinks.",
    ),
    "Tipp|Eine hohe Auslastung ist ein Anlass, die erfasste Arbeitszeit und die Terminplanung gemeinsam zu prüfen. Die Zahlungseingänge findest du unter «Finanzen › Buchhaltung».",
)

guide(
    15,
    "Den Umsatz vergleichen und Belege finden",
    "Auswertungen   /   Monat   /   Umsatz   /   Umsatz nach Klient:in",
    [
        ("monate", (0, 186, 476, 295), [(337, 213, "l")], (44, 155, 485, 111)),
        (
            "belege",
            (100, 1, 467, 72),
            [(219, 26, "r", 2), (175, 61, "r", 3)],
            (44, 303, 485, 119),
        ),
    ],
    (
        "Gleiche Zeiträume vergleichen",
        "Vom 1. bis 23. November liegt der Umsatz CHF 565.70 über dem 1. bis 23. Oktober. Das entspricht 17.08 %. Bei null Umsatz im Vorjahr entfällt der Prozentvergleich.",
    ),
    (
        "Person suchen",
        "Öffne «Umsatz nach Klient:in». Suche nach Name oder Belegnummer und klappe die Zeile der gewünschten Person auf.",
    ),
    (
        "Beleg öffnen",
        "Bei Laura Marti stammen die CHF 1'367.05 aus einer Rechnung. Klicke auf den Beleg 2026-0038, um die Positionen einzeln zu prüfen.",
    ),
    "Gut zu wissen|Der Umsatz folgt dem Rechnungsdatum. Gutschriften reduzieren ihn. Entwürfe und Zahlungseingänge erhöhen ihn nicht. Den offenen Betrag findest du unter «Offene Debitoren».",
)

special(
    16,
    "Schnellzugriff für den Betriebsalltag",
    "Wähle eine Zeile. Die Zahl rechts entspricht der Seite in der gedruckten Ausgabe.",
    "shortcuts",
    "Tipp|Zu diesem Verzeichnis kommst du von jeder Anleitung über «Schnellzugriff». Die nächste Seite hilft bei fehlenden Einsätzen, gesperrten Eingaben und Problemen beim Abgleich.",
)

special(
    16,
    "Was tun, wenn etwas fehlt oder gesperrt ist?",
    "Klicke auf die Seitenzahl rechts, um zur ausführlichen Anleitung zu gelangen.",
    "help",
    "Achtung|Melde dich bei ausstehenden Änderungen nicht ab und lösche keine lokalen Daten. Bei anhaltenden Problemen melde Zeitpunkt, Ansicht und Fehlermeldung ohne Personendaten an den Support.",
)
