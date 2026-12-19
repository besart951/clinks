"""Spezielle Seiten für den Einstieg, Gegenüberstellungen und rasches Nachschlagen."""

from datetime import date, timedelta

from layout import (
    BLUE,
    BOLD,
    GREEN,
    GREY,
    HEAVY,
    INK,
    NORMAL,
    PALE,
    PAPER,
    WHITE,
    Book,
)
from seiten import CHAPTERS, PAGES

FIRST = {
    c: next(n for n, p in enumerate(PAGES, 3) if p[0] == c)
    for c in range(1, len(CHAPTERS) + 1)
}
COUNT = len(PAGES) + 2


def page_starting_with(prefix):
    (page,) = [n for n, p in enumerate(PAGES, 3) if p[1].startswith(prefix)]
    return page


SHORTCUTS = [
    (
        "Akte und Verordnung",
        [
            ("Versicherungsangaben ergänzen", "Fehlende Angaben"),
            ("Kontaktwert ändern oder kopieren", "Eine Angabe ändern"),
            ("Ablaufende Verordnungen suchen", "Welche Verordnungen"),
            ("Folgeverordnung vorbereiten", "Die nächste Verordnung"),
        ],
    ),
    (
        "Woche und Tour",
        [
            ("Serie fortsetzen", "Eine Serie im gleichen"),
            ("Arbeitsfenster übernehmen", "Arbeitsfenster für die Woche"),
            ("Passende Person vorschlagen", "Für einen offenen Einsatz"),
            ("Tagesplan oder Excel ausgeben", "Tagesplan drucken"),
        ],
    ),
    (
        "Einsatz und Team",
        [
            ("Ausfall mit der Reserve abdecken", "Kurzfristiger Ausfall"),
            ("Pflegebericht nachtragen", "Einen fehlenden Pflegebericht"),
            ("Persönliche Erinnerung öffnen", "Meldung oder persönliche"),
            ("Fehlende Zeiten klären", "Tage ohne Arbeitszeit"),
        ],
    ),
    (
        "Monat und Abrechnung",
        [
            ("KLV-Restminuten nachsehen", "Restminuten je Kategorie"),
            ("Besuche für die Rechnung wählen", "Offene Einsätze für die Rechnung"),
            ("Überfällige Rechnung finden", "Die Rechnung mit dem längsten"),
            ("Umsatz und Belege vergleichen", "Den Umsatz vergleichen"),
        ],
    ),
]

INDEX = page_starting_with("Schnellzugriff")


def shortcuts(d):
    for i, (heading, links) in enumerate(SHORTCUTS):
        x, y = 32 + (i % 2) * 400, 122 + (i // 2) * 184
        d.box(x, y, 378, 29, PALE, 6)
        d.txt(x + 10, y + 7, heading, 12.6, HEAVY, BLUE)
        for j, (title, prefix) in enumerate(links):
            top = y + 32 + j * 34
            target = page_starting_with(prefix)
            d.txt(x + 10, top + 9, title, 11.8, BOLD, INK, limit=293)
            d.txt(x + 331, top + 9, str(target), 11.8, HEAVY, BLUE, "right")
            d.arrow(x + 346, top + 16, x + 361, top + 16, BLUE, 1.3)
            d.line(x + 9, top + 33, x + 368, top + 33)
            d.link(x, top, 378, 33, target)


def cover(d):
    d.begin("CLinks Spitex")
    d.box(0, 0, d.w, d.h, "#102B4B")
    d.box(403, 0, d.w - 403, d.h, "#DDEBFB")
    d.box(406, 69, 393, 333, "#B8D7FB", 18)
    d.txt(39, 37, "CLinks", 21, HEAVY, WHITE)
    d.txt(39, 139, "Spitex", 56, HEAVY, WHITE)
    d.txt(41, 211, "Das Handbuch für", 26, BOLD, WHITE)
    d.txt(41, 244, "Inhaberinnen", 26, BOLD, WHITE)
    d.txt(41, 277, "und Inhaber", 26, BOLD, WHITE)
    d.line(42, 335, 114, 335, "#57DBC4", 3)
    d.text(
        41,
        359,
        288,
        "Vom ersten Kontakt über die Tourenplanung bis zum Monatsabschluss.",
        15,
        21,
        3,
        col="#D4E6FC",
    )
    d.box(41, 463, 209, 43, WHITE, 8)
    d.txt(57, 478, "Zum Inhaltsverzeichnis", 12.5, HEAVY, BLUE)
    d.arrow(212, 484, 232, 484)
    d.link(41, 463, 209, 43, 2)
    d.txt(41, 546, "Ausgabe 12 / 2026     ·     Deutsch (Schweiz)", 10, BOLD, "#BDD4EB")
    d.image("tour", 352, 91, 469, 331, (97, 0, 475, 255))
    d.box(634, 272, 153, 286, INK, 17)
    d.image("mobile-visit", 640, 280, 141, 270, frame=False)
    d.txt(430, 471, "STILLE SPITEX SEELAND", 10.2, HEAVY, BLUE)
    d.text(
        430, 491, 180, "Schritt für Schritt mit Daten aus der Demo.", 12, 16, 3, col=INK
    )
    d.end(True)


def contents(d):
    d.begin("Inhaltsverzeichnis")
    d.txt(32, 24, "CLinks   /   Spitex", 13, HEAVY, BLUE)
    d.txt(32, 60, "Was möchtest du erledigen?", 27, HEAVY)
    d.txt(
        33,
        102,
        "Wähle ein Kapitel oder springe direkt zum gewünschten Ablauf.",
        12,
        NORMAL,
        GREY,
    )
    d.box(645, 55, 165, 35, PALE, 6)
    d.txt(658, 65, "Schnellzugriff", 12, HEAVY, BLUE)
    d.arrow(780, 72, 795, 72)
    d.link(645, 55, 165, 35, INDEX)
    for i, name in enumerate(CHAPTERS):
        x = 32 + (i // 8) * 403
        y = 145 + (i % 8) * 40
        pg = FIRST[i + 1]
        d.line(x, y, x + 375, y)
        d.txt(x + 4, y + 13, f"{i + 1:02}", 12, HEAVY, BLUE)
        d.txt(x + 39, y + 12, name, 13, BOLD, limit=296)
        d.txt(x + 366, y + 12, str(pg), 13, BOLD, GREY, "right")
        d.link(x, y, 375, 39, pg)
    for i, (s, target) in enumerate(
        [
            ("Ablauf in zehn Schritten", 3),
            ("Serien vergleichen", 25),
            ("Kurzfristiger Ausfall", 34),
            ("Monate abschliessen", 45),
        ]
    ):
        x = 32 + 197 * i
        d.box(x, 488, 186, 49, PALE, 6)
        d.txt(x + 11, 507, s, 11, BOLD, BLUE, limit=145)
        d.arrow(x + 157, 513, x + 171, 513)
        d.link(x, 488, 186, 49, target)
    d.end()


FLOW = [
    (
        "Klientin aufnehmen",
        "Verena Baumann suchen, Kontaktdaten und Adresse prüfen.",
        "klienten",
        (100, 54, 262, 134),
        14,
    ),
    (
        "Verordnung prüfen",
        "Die Vorgaben in der Akte mit dem Original vergleichen.",
        "akte",
        (101, 139, 302, 212),
        19,
    ),
    (
        "Besuche planen",
        "Ab 23. November alle drei Tage einen offenen Besuch anlegen.",
        "tage",
        (9, 158, 205, 220),
        24,
    ),
    (
        "Person zuteilen",
        "Die offenen Besuche im Tourenplan einzeln besetzen.",
        "tour",
        (102, 101, 205, 145),
        27,
    ),
    (
        "Woche freigeben",
        "Besetzung kontrollieren und die Woche sichtbar machen.",
        "sichtbar",
        (39, 27, 151, 85),
        32,
    ),
    (
        "Besuch öffnen",
        "Die Pflegeperson prüft Adresse und Ankunftszeit in der Liste.",
        "mobil",
        (5, 117, 147, 179),
        35,
    ),
    (
        "Dokumentieren",
        "Leistungen und gemessene Vitalwerte beim Besuch erfassen.",
        "erfassen",
        (0, 60, 151, 132),
        36,
    ),
    (
        "Monat abschliessen",
        "Vorgaben und Ist-Werte vergleichen, Abweichungen klären und abschliessen.",
        "fertig",
        (363, 176, 468, 221),
        45,
    ),
    (
        "Rechnung stellen",
        "Im Büro die geprüften Positionen erfassen und den Versand kontrollieren.",
        "entwurfrechnung",
        (341, 190, 468, 248),
        47,
    ),
    (
        "Zahlung abgleichen",
        "Gutschriften zuordnen und den offenen Restbetrag prüfen.",
        "zahlung",
        (102, 42, 315, 105),
        49,
    ),
]


def flow(d, offset):
    for i, (title, description, name, crop, pg) in enumerate(FLOW[offset : offset + 5]):
        x = 80 if i < 3 else 204
        x += 239 * (i % 3)
        y = 125 if i < 3 else 309
        clr = GREEN if offset else BLUE
        d.dot(x + 11, y + 9, i + offset + 1, 11, clr)
        d.txt(x + 30, y + 2, title, 13, HEAVY, limit=170)
        d.image(name, x, y + 33, 199, 72, crop)
        d.text(x, y + 116, 210, description, 10.7, 13.2, 3, col=INK)
        d.txt(x, y + 159, f"Seite {pg}", 10.3, BOLD, clr)
        d.link(x - 7, y - 3, 221, 176, pg)
        if i in (0, 1, 3):
            d.arrow(x + 211, y + 64, x + 230, y + 64, clr)
    d.line(776, 194, 790, 194, clr, 1.6)
    d.line(790, 194, 790, 303, clr, 1.6)
    d.line(790, 303, 174, 303, clr, 1.6)
    d.line(174, 303, 174, 374, clr, 1.6)
    d.arrow(174, 374, 195, 374, clr)


def roles(d):
    d.image("pflegerolle", 32, 126, 266, 340, (183, 0, 473, 277))
    d.txt(326, 136, "Rechte der Vorlagen", 14, HEAVY)
    data = [
        ("Aufgabe", "Admin", "Leitung", "Planung", "Pflege"),
        ("Eigene freigegebene Einsätze", "Ja", "Ja", "Ja", "Ja"),
        ("Touren und Akten bearbeiten", "Ja", "Ja", "Ja", "–"),
        ("Woche freigeben", "Ja", "Ja", "Ja", "–"),
        ("Teamzeiten freigeben", "Ja", "Ja", "–", "–"),
        ("Rollen und Team verwalten", "Ja", "–", "–", "–"),
    ]
    for i, row in enumerate(data):
        y = 168 + i * 38
        d.box(324, y, 486, 38, INK if i == 0 else PAPER if i % 2 else WHITE)
        d.txt(334, y + 13, row[0], 11, BOLD, WHITE if i == 0 else INK, limit=213)
        for j, val in enumerate(row[1:]):
            d.txt(
                575 + j * 66,
                y + 13,
                val,
                10.6,
                HEAVY,
                WHITE if i == 0 else GREEN if val == "Ja" else GREY,
                "center",
            )
    d.text(
        326,
        410,
        471,
        "Ein Strich bedeutet, dass die Vorlage dieses Recht nicht enthält. Wähle links eine Rolle und kontrolliere rechts die einzelnen Berechtigungen. Unter «Team» weist du die geprüfte Rolle einer Person zu.",
        11.3,
        15,
        4,
    )


def phone(d):
    d.box(32, 134, 327, 187, PAPER, 9)
    d.box(57, 164, 155, 99, WHITE, 6, INK, 2)
    d.line(134, 263, 134, 277, INK, 3)
    d.line(112, 277, 156, 277, INK, 3)
    d.txt(133, 186, "Anmeldung", 11, BOLD, GREY, "center")
    d.txt(133, 207, "4   8", 24, HEAVY, BLUE, "center")
    d.arrow(221, 212, 254, 212)
    d.box(266, 155, 66, 119, WHITE, 10, INK, 2)
    d.line(291, 165, 307, 165, INK, 2)
    d.txt(299, 194, "4   8", 16, HEAVY, BLUE, "center")
    d.line(291, 230, 298, 237, GREEN, 2.5)
    d.line(298, 237, 310, 220, GREEN, 2.5)
    d.txt(196, 294, "Beispiel für den Zahlenabgleich", 10.6, BOLD, GREY, "center")
    d.txt(36, 346, "Am Computer", 15, HEAVY)
    d.text(
        36,
        377,
        321,
        "Melde dich auf beiden Geräten mit demselben Konto an. Wähle im Web-Profil «Geräte und Sicherheit» und «Gerät verknüpfen». Bestätige das Passwort und, falls nötig, den zweiten Faktor.",
        12,
        16,
        5,
    )
    for i, (label, body) in enumerate(
        [
            (
                "QR-Code scannen",
                "Öffne in der App «Mehr › Geräte und Sicherheit». Scanne den angezeigten QR-Code innerhalb von zwei Minuten. Bestätige die Einrichtung biometrisch.",
            ),
            (
                "Verknüpfung abschliessen",
                "Bewahre die einmalig angezeigten Notfallcodes separat auf. Bestätige die Kopplung innert fünf Minuten auf dem Handy.",
            ),
            (
                "Nächste Anmeldung prüfen",
                "Gib die beiden Ziffern vom Computer auf dem Handy ein. Bestätige die Anmeldung nur, wenn du sie selbst gestartet hast.",
            ),
        ]
    ):
        y = 137 + i * 114
        d.dot(407, y + 8, i + 1, 12)
        d.txt(432, y, label, 14, HEAVY)
        d.text(432, y + 25, 362, body, 12.2, 16.2, 4)
        if i < 2:
            d.line(407, y + 24, 407, y + 95, BLUE, 1.1)


def patterns(d):
    rows = [
        ("Einmalig", "einmal", (3, 86, 472, 176), [0], "Wiederholen aus", BLUE),
        (
            "Alle 3 Tage",
            "tage",
            (9, 158, 203, 220),
            range(0, 28, 3),
            "Abstand 3   /   Tage",
            GREEN,
        ),
        (
            "Alle 2 Wochen",
            "wochen",
            (9, 138, 348, 185),
            [0, 3, 14, 17],
            "Wochen   /   Mo und Do",
            BLUE,
        ),
    ]
    for i, (title, name, crop, days, subtitle, col) in enumerate(rows):
        x = 32 + 264 * i
        d.box(x, 124, 250, 349, PAPER, 10)
        d.txt(x + 14, 139, title, 16, HEAVY)
        d.txt(x + 14, 164, subtitle, 11, BOLD, col)
        d.image(name, x + 11, 187, 228, 91, crop)
        for a, day in enumerate(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]):
            d.txt(x + 31 + a * 31.5, 294, day, 10, BOLD, GREY, "center")
        for j in range(28):
            value = date(2026, 11, 23) + timedelta(days=j)
            cx = x + 31 + (j % 7) * 31.5
            cy = 321 + (j // 7) * 29
            if j in days:
                d.dot(cx, cy, value.day, 11.8, col)
            else:
                d.txt(cx, cy - 5.5, str(value.day), 11, NORMAL, GREY, "center")
        d.line(x + 14, 431, x + 236, 431)
        total = "1 Einsatz" if i == 0 else f"{len(days)} Einsätze"
        d.txt(x + 14, 444, total, 12, HEAVY, col)
        d.txt(x + 234, 445, "23.11. bis 20.12.", 10, BOLD, GREY, "right")


MOBILE = {
    "visits": (
        [("mobil", None), ("mobil", (2, 106, 149, 274))],
        [
            (
                "Woche oder Tag anzeigen",
                "Öffne «Kalender» und «Liste». Wähle den Tag oder die Woche. Prüfe den Namen des Arbeitsbereichs ganz oben.",
            ),
            (
                "Ankunft vorbereiten",
                "Lies die Uhrzeit, das Ankunftsfenster und die Tätigkeit. Tippe für die Route auf die Adresse. Über «Kontakte» erreichst du die verfügbaren Ansprechpersonen.",
            ),
            (
                "Besuch dokumentieren",
                "Öffne direkt auf der Karte «Leistungen» und «Vitalwerte». Vergleiche beim nächsten Besuch erneut Name und Uhrzeit.",
            ),
        ],
    ),
    "capture": (
        [("erfassen", None), ("vital", None)],
        [
            (
                "Leistungen auswählen",
                "Hake die Tätigkeiten unter «Laut Verordnung» ab. Passe die Minuten mit Plus und Minus in Fünferschritten an. Kontrolliere unten die Summen A, B und C.",
            ),
            (
                "Weitere Leistung ergänzen",
                "Wähle unter «Ausserhalb der Verordnung» die Kategorie, beschreibe die Tätigkeit und wähle «Leistung hinzufügen». Informiere die Leitung bei Unklarheiten.",
            ),
            (
                "Messwerte speichern",
                "Öffne «Vitalwerte» auf der Einsatzkarte. Prüfe Einheiten und Eingaben. Ergänze bei Bedarf eine Bemerkung und tippe auf «Vitalwerte speichern».",
            ),
        ],
    ),
    "handoff": (
        [("mobile-start", None), ("mobile-visit", None)],
        [
            (
                "Teamchat öffnen",
                "Tippe auf der Startseite oder unter «Mehr» auf «Teamchat». Wähle die richtige Gruppe oder die gewünschte Person für eine Direktnachricht.",
            ),
            (
                "Einsatzbezogen übergeben",
                "Öffne den Besuch und wähle «Übergabe». Halte fest, was offen ist und wer es bis wann übernimmt. Sende den Hinweis im zugehörigen Gespräch.",
            ),
            (
                "Verlauf nachlesen",
                "Mit «Ältere Nachrichten» blätterst du zurück. «Neueste Nachrichten» führt zum aktuellen Stand. Prüfe bei einer Rückfrage zuerst den Einsatz.",
            ),
        ],
    ),
}


def mobile(d, style):
    images, steps = MOBILE[style]
    d.box(32, 122, 404, 355, PAPER, 9)
    for i, (name, crop) in enumerate(images):
        d.image(name, 46 + 192 * i, 136, 183, 323, crop)
    for i, (title, desc) in enumerate(steps):
        y = 131 + i * 118
        d.dot(464, y + 9, i + 1, 11)
        d.txt(487, y + 2, title, 14, HEAVY, limit=320)
        d.text(487, y + 27, 317, desc, 11.7, 15.4, 5)
        if i < 2:
            d.line(462, y + 102, 810, y + 102)


def help_table(d):
    rows = [
        (
            "Einsatz fehlt auf dem Handy",
            "Richtiger Tag und Arbeitsbereich? Prüfe, ob die Person zugeteilt und die Woche freigegeben ist. Kontrolliere dann den Abgleich.",
            32,
        ),
        (
            "Falscher Serienrhythmus",
            "Prüfe «Planen ab», Abstand und Einheit. Vergleiche die nächsten Daten vor dem Speichern. Suche bei Doppelungen zuerst die bestehende Serie.",
            25,
        ),
        (
            "Menü oder Knopf fehlt",
            "Prüfe Modul, Rolle und «Nur Ansicht». Prüfe mit der Administration die einzelne Berechtigung im richtigen Arbeitsbereich.",
            9,
        ),
        (
            "Leistung lässt sich nicht ändern",
            "Prüfe Gültigkeit der Verordnung und Monatsstatus. Bei «Abgeschlossen» muss die Leitung vor der Korrektur wiedereröffnen.",
            45,
        ),
        (
            "Stunden fehlen im Export",
            "Prüfe Monat, Abgabe und Freigabe der Woche. Vergleiche die Tageszeiten der Person mit der Vorschau im Lohnexport.",
            41,
        ),
        (
            "Offline oder Abgleich ausstehend",
            "Verbindung wiederherstellen, Sync-Status öffnen und ausstehende Änderungen prüfen. Warte auf «Alles gespeichert». Prüfe das Ergebnis vor einer neuen Eingabe.",
            5,
        ),
    ]
    for i, (label, body, p) in enumerate(rows):
        y = 121 + i * 60
        d.box(32, y, 778, 58, PAPER if i % 2 == 0 else WHITE, 5)
        d.text(45, y + 13, 190, label, 12, 15, 2, HEAVY, INK)
        d.text(248, y + 9, 476, body, 11.2, 14, 3)
        d.txt(794, y + 23, f"Seite {p}", 11, BOLD, BLUE, "right")
        d.link(731, y + 3, 75, 51, p)


def render(path):
    d = Book(path, "Inhaberhandbuch", COUNT, index=INDEX)
    cover(d)
    contents(d)
    styles = {
        "roles": roles,
        "phone": phone,
        "patterns": patterns,
        "help": help_table,
        "shortcuts": shortcuts,
        "flow1": lambda d: flow(d, 0),
        "flow2": lambda d: flow(d, 5),
    }
    for ch, title, nav, style, args, note in PAGES:
        d.begin(title, f"{ch:02}    /    {CHAPTERS[ch - 1]}", nav, d.n + 1 == FIRST[ch])
        if style in MOBILE:
            mobile(d, style)
        elif style in styles:
            styles[style](d)
        else:
            getattr(d, style)(*args)
        d.note(note)
        d.end()
    d.save()
