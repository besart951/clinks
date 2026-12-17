"""A4-Hochformat für den Arbeitsplatz und die wiederkehrenden Kontrollen."""

from layout import (
    BLUE,
    BOLD,
    GREEN,
    GREY,
    HEAVY,
    INK,
    MINT,
    NORMAL,
    PALE,
    WHITE,
    Book,
)

FINDER = [
    (
        "Einrichten und planen",
        [
            ("Firma und Module", "Einstellungen › Firma oder Abo & Rechnungen", "6–7"),
            ("Team und Pensum", "Einstellungen › Team › Person auswählen", "8–10"),
            ("Zugriff und Geräte", "Einstellungen › Profil › Sicherheit", "11–13"),
            ("Klientin aufnehmen", "Spitex › Klient:innen › Neue:r Klient:in", "14–16"),
            ("Ärztliche Verordnung", "Akte › Ärztliche Verordnung", "17"),
            ("Pflegebericht", "Klientenakte › Pflege › Pflegebericht (PDF)", "18–19"),
            ("Besuch oder Serie", "Akte › Einsatzplanung › Einsatz planen", "20–22"),
            ("Tour zuteilen", "Kalender › Spitex › Team › Zuweisen", "23–24"),
            ("Woche freigeben", "Kalender › Team › Entwurf › Woche freigeben", "25–26"),
            ("Ausfall abdecken", "Offene Einsätze › Springer-Reserve", "27"),
        ],
    ),
    (
        "Dokumentieren und abrechnen",
        [
            ("Eigene Einsätze", "Kalender › Liste › Nur meine", "28"),
            ("Pflegeleistungen", "Eigener Einsatz › Leistungen oder Vitalwerte", "29"),
            ("Arbeitszeit", "Zeiterfassung › Meine Zeit › Woche einreichen", "30"),
            (
                "Zeit prüfen und exportieren",
                "Zeiterfassung › Team › Lohnexport",
                "31–33",
            ),
            ("Monatsabschluss", "Spitex › Leistungen › Monat › Auswahl", "34–35"),
            ("Rechnung stellen", "Finanzen › Rechnungen › Neue Rechnung", "36"),
            (
                "Zahlungen und Ausgaben",
                "Finanzen › Zahlungseingang oder Ausgaben",
                "37–38",
            ),
            (
                "Aufgaben und Übergaben",
                "Kalender › Board oder in der App › Einsatz",
                "39–41",
            ),
            ("Dokumente und Verträge", "Akte › Dokumente oder Verträge", "42–43"),
            (
                "Auswertung und Hilfe",
                "Auswertungen › Export oder Hilfe & Support",
                "44–45",
            ),
        ],
    ),
]

CHECKS = [
    (
        "Betrieb einrichten",
        "Vor dem ersten Einsatz",
        [
            (
                "Betrieb und Konto",
                [
                    ("Arbeitsbereich, Firmenname, Adresse und Logo kontrollieren.", 6),
                    (
                        "IBAN, QR-IBAN, Versandart, Zahlungsfrist und Mahnstufen prüfen.",
                        6,
                    ),
                    ("Spitex und alle benötigten Module im Abo kontrollieren.", 7),
                ],
            ),
            (
                "Team und Zugriff",
                [
                    ("Persönliche Einladungen verschicken und Rollen überprüfen.", 8),
                    ("Pensum, Sollzeit und Startdatum je Person erfassen.", 10),
                    ("Zweiten Faktor einrichten, Geräte und Notfallzugang prüfen.", 11),
                ],
            ),
            (
                "Probelauf",
                [
                    ("In der Demo eine Akte mit Verordnung und Beziehung prüfen.", 16),
                    ("Einen Besuch anlegen, zuweisen und die Testwoche freigeben.", 20),
                    (
                        "Mit der Pflegeperson die eigene Liste und Erfassung durchgehen.",
                        28,
                    ),
                ],
            ),
        ],
    ),
    (
        "Tageskontrolle",
        "Zu Dienstbeginn und vor der Übergabe",
        [
            (
                "Tagesplanung",
                [
                    ("Richtigen Betrieb, heutigen Tag und Wochenstatus prüfen.", 23),
                    ("Offene Einsätze, Absagen und Springer-Reserve bearbeiten.", 27),
                    ("Zeitfenster, Überschneidungen und Wegzeiten kontrollieren.", 23),
                ],
            ),
            (
                "Im Einsatz",
                [
                    ("Änderungen mitteilen und die neue Zuteilung kontrollieren.", 25),
                    ("Rückfragen zu Verordnung, Einsatzadresse und Zugang klären.", 15),
                    ("Fehlende Leistungen und Vitalwerteinträge nachverfolgen.", 29),
                ],
            ),
            (
                "Übergabe",
                [
                    ("Pausen, Tageszeiten und ausstehende Einträge prüfen.", 30),
                    (
                        "Meldungen sichten und offene Aufgaben einer Person zuweisen.",
                        39,
                    ),
                    ("Übergaben prüfen und ausstehende Änderungen abgleichen.", 41),
                ],
            ),
        ],
    ),
    (
        "Wochenkontrolle",
        "Nächste Touren und vergangene Arbeitswoche",
        [
            (
                "Nächste Woche planen",
                [
                    ("Enddaten der Serien und Gültigkeit der Verordnungen prüfen.", 17),
                    (
                        "Neue Zeiträume anlegen und erste Folgetermine kontrollieren.",
                        22,
                    ),
                    (
                        "Ferien und Absenzen mit Pensum und Wochenauslastung abgleichen.",
                        24,
                    ),
                ],
            ),
            (
                "Plan freigeben",
                [
                    (
                        "Offene Besuche zuteilen und die Reserve für Ausfälle klären.",
                        27,
                    ),
                    (
                        "Kalenderwoche, Team und Zahl offener Einsätze vor Freigabe prüfen.",
                        26,
                    ),
                    (
                        "Freigabe bestätigen und Sichtbarkeit bei der Pflege kontrollieren.",
                        28,
                    ),
                ],
            ),
            (
                "Vergangene Woche abschliessen",
                [
                    ("Fehlende Wochenabgaben und Pausenhinweise klären.", 31),
                    ("Tagesdetails prüfen, Wochen freigeben oder zurückgeben.", 31),
                    ("Zurückgegebene Wochen nach der Korrektur erneut prüfen.", 31),
                ],
            ),
        ],
    ),
    (
        "Monatskontrolle",
        "Leistungen, Lohn und Finanzen",
        [
            (
                "Leistungen prüfen",
                [
                    ("Monat und KLV-Kategorien A, B und C kontrollieren.", 34),
                    (
                        "Erfasstes mit Verordnungen vergleichen und Abweichungen klären.",
                        34,
                    ),
                    (
                        "Fälle nach Begründung gruppieren und Abschluss je Zeile prüfen.",
                        35,
                    ),
                ],
            ),
            (
                "Lohn und Rechnungen",
                [
                    (
                        "Freigaben, Ferien, Monat und Vorschau vor dem CSV-Export prüfen.",
                        32,
                    ),
                    ("Empfänger, Positionen und Zahlteil separat kontrollieren.", 36),
                    ("Rechnungen stellen, Versand und offene Beträge prüfen.", 37),
                ],
            ),
            (
                "Auswertung",
                [
                    ("Gutschriften zuordnen und fällige Mahnungen einzeln prüfen.", 37),
                    (
                        "Ausgaben mit Belegen vergleichen und Buchhaltung kontrollieren.",
                        38,
                    ),
                    (
                        "Umsatz, offene Posten und Auslastung prüfen und exportieren.",
                        44,
                    ),
                ],
            ),
        ],
    ),
]


def heading(d, kind, title, sub):
    d.begin(title)
    d.txt(32, 27, "CLinks   /   Spitex", 13, HEAVY, BLUE)
    d.txt(563, 28, kind, 11, BOLD, GREY, "right")
    d.line(32, 52, 563, 52)
    d.txt(32, 70, title, 24, HEAVY, INK, limit=531)
    d.txt(32, 110, sub, 11.8, NORMAL, GREY)


def finder(path):
    d = Book(path, "Schnellübersicht", 2, True)
    for n, (title, rows) in enumerate(FINDER):
        heading(
            d,
            "Schnellübersicht",
            title,
            "Die Seitenzahlen rechts führen zur passenden Anleitung im Inhaberhandbuch.",
        )
        d.box(32, 146, 531, 31, INK, 4)
        for x, label in [(43, "Aufgabe"), (213, "Weg in CLinks"), (517, "Seite")]:
            d.txt(x, 156, label, 10.7, BOLD, WHITE)
        for i, (task, nav, page) in enumerate(rows):
            y = 177 + i * 40
            d.txt(42, y + 14, task, 11.2, BOLD, limit=165)
            d.txt(213, y + 14, nav, 11, NORMAL, GREY, limit=291)
            d.txt(548, y + 14, page, 11.3, HEAVY, BLUE, "right")
            d.line(32, y + 40, 563, y + 40)
        if not n:
            d.txt(32, 601, "Welche Wiederholung brauche ich?", 15, HEAVY)
            for i, (name, crop, label, s) in enumerate(
                [
                    (
                        "einmal",
                        (2, 89, 200, 161),
                        "Ein Besuch",
                        "«Wiederholen» aus lassen.",
                    ),
                    (
                        "tage",
                        (2, 108, 219, 180),
                        "Alle drei Tage",
                        "Abstand 3, Einheit «Tage».",
                    ),
                    (
                        "wochen",
                        (2, 108, 240, 180),
                        "Alle zwei Wochen",
                        "Abstand 2, «Wochen», Mo und Do markieren.",
                    ),
                ]
            ):
                x = 32 + i * 180
                d.image(name, x, 633, 165, 75, crop)
                d.txt(x, 720, label, 12, HEAVY, BLUE)
                d.text(x, 742, 164, s, 11.1, 15, 3)
        else:
            d.txt(
                32,
                601,
                "Plan, Arbeitswoche und Leistungsmonat unterscheiden",
                15,
                HEAVY,
            )
            for i, (label, desc) in enumerate(
                [
                    (
                        "Einsatzplan",
                        "Die Pflege sieht die eigenen zugeteilten Besuche der Woche.",
                    ),
                    (
                        "Arbeitswoche",
                        "Freigegebene Wochen fliessen in den Lohnexport ein.",
                    ),
                    (
                        "Leistungsmonat",
                        "Der Abschluss sperrt Leistungskorrekturen. Erstelle die Rechnung separat.",
                    ),
                ]
            ):
                y = 634 + 52 * i
                d.dot(43, y + 10, i + 1, 11, GREEN)
                d.txt(64, y + 3, label, 11.5, HEAVY)
                d.text(195, y + 3, 361, desc, 11.4, 15, 2)
        d.end()
    d.save()


def checklists(path):
    d = Book(path, "Checklisten", 4, True)
    for idx, (title, sub, sections) in enumerate(CHECKS):
        heading(d, f"Checkliste    /    {idx + 1} von 4", title, sub)
        for label, x, stop in [
            ("Datum / Zeitraum", 32, 254),
            ("Verantwortlich", 280, 563),
        ]:
            d.txt(x, 148, label, 10, BOLD, GREY)
            d.line(x, 184, stop, 184, GREY)
        d.txt(563, 199, "Seiten im Handbuch", 9.6, BOLD, GREY, "right")
        for i, (group, rows) in enumerate(sections):
            y = 219 + i * 147
            d.box(32, y, 531, 27, PALE if i != 2 else MINT, 4)
            d.txt(42, y + 7, group, 12.1, HEAVY, BLUE if i != 2 else GREEN)
            for j, (label, page) in enumerate(rows):
                yy = y + 39 + j * 33
                d.box(42, yy, 13, 13, WHITE, 2, GREY, 1)
                d.txt(68, yy + 1, label, 11.1, NORMAL, INK, limit=444)
                d.txt(546, yy + 1, str(page), 10.8, BOLD, GREY, "right")
                d.line(68, yy + 22, 548, yy + 22)
        d.txt(32, 667, "Offene Punkte, Zuständigkeit und Termin", 12.7, HEAVY)
        for y in [716, 750, 784]:
            d.line(32, y, 563, y, GREY, 0.55)
        d.end()
    d.save()
