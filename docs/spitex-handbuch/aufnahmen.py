"""Capture only the local CLinks demo, using the sample week from the browser tests."""

import os
import re
import sys
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "output/playwright/spitex"
OUT.mkdir(parents=True, exist_ok=True)
BASE = "http://127.0.0.1:15176/"
GROUPS = sys.argv[1:]


def login(browser, care=False):
    page = browser.new_page(
        viewport={"width": 390 if care else 1300, "height": 844 if care else 860},
        locale="de-CH",
        timezone_id="Europe/Zurich",
        device_scale_factor=2,
        reduced_motion="reduce",
        service_workers="block",
        storage_state={
            "cookies": [],
            "origins": [
                {
                    "origin": BASE.rstrip("/"),
                    "localStorage": [
                        {
                            "name": "clinks.workspace.network",
                            "value": '{"minLatency":0,"maxLatency":0,"failureRate":0,"simulateOffline":false}',
                        }
                    ],
                }
            ],
        },
    )
    page.set_default_timeout(6500)
    page.clock.install(time=datetime.fromisoformat("2026-11-23T09:00:00+00:00"))
    page.goto(BASE + "#/login")
    page.get_by_label("E-Mail-Adresse").fill(
        "daniel.moser@spitex-seeland.ch" if care else "besi@stille.ch"
    )
    page.get_by_label("Passwort", exact=True).fill("demo1234")
    button(page, "Anmelden").click()
    page.wait_for_url("**/#/dashboard")
    if not care:
        button(page, "Arbeitsbereich").click()
        page.get_by_role("menuitem", name="Stille Spitex Seeland").click()
    page.wait_for_timeout(950)
    return page


def button(root, name):
    return root.get_by_role("button", name=name, exact=isinstance(name, str))


def goto(page, route):
    page.goto(BASE + "#/" + route)
    page.wait_for_timeout(700)


def shot(page, name, area=None):
    page.mouse.move(0, 0)
    page.wait_for_timeout(650)
    page.locator('[data-slot="skeleton"]:visible').first.wait_for(state="hidden")
    page.wait_for_timeout(200)
    if area:
        area.scroll_into_view_if_needed()
    opts = {
        "path": OUT / (name + ".png"),
        "animations": "disabled",
        "caret": "hide",
        "timeout": 6500,
    }
    (area or page).screenshot(**opts)
    (OUT / (name + ".txt")).write_text((area or page.locator("body")).aria_snapshot())
    print(name, flush=True)


def overview(p):
    for name, route in [
        ("start", "dashboard"),
        ("firma", "settings"),
        ("abo", "settings/billing"),
        ("team", "settings/team"),
        ("profil", "settings/profile"),
        ("journal", "activity"),
        ("klienten", "spitex/clients"),
        ("tour", "calendar?view=team&date=2026-11-24"),
        ("aufgaben", "calendar?view=board&types=tasks"),
        ("monat", "spitex/services"),
        ("vergleich", "spitex/time"),
        ("zeit", "time"),
        ("zahlung", "finance/payments"),
        ("spesen", "finance/expenses"),
        ("zahlen", "insights"),
        ("post", "mail"),
        ("dokumente", "documents"),
    ]:
        goto(p, route)
        if name == "start":
            p.wait_for_timeout(1500)
        shot(p, name)


def clients(p):
    goto(p, "spitex/clients")
    p.get_by_role("link", name=re.compile("Verena Baumann")).first.click()
    p.wait_for_timeout(550)
    shot(p, "akte")
    box = p.get_by_role("region", name="Einsatzplanung", exact=True)
    button(box, "Einsatz planen").click()
    box.get_by_label("Tätigkeit").fill("Morgendliche Begleitung")
    shot(p, "einmal", box)
    box.get_by_role("switch", name="Wiederholen").click()
    button(box, "Donnerstag").click()
    box.get_by_label("Abstand").fill("2")
    shot(p, "wochen", box)
    box.get_by_text("Tage", exact=True).click()
    box.get_by_label("Abstand").fill("3")
    shot(p, "tage", box)
    button(box, "10 offene Einsätze anlegen").click()
    btn = button(box, "Nächsten Zeitraum planen")
    btn.wait_for()
    shot(p, "serie", box)
    btn.click()
    p.wait_for_timeout(4100)
    shot(p, "weiter", box)
    p.reload()
    button(p, "Versicherung Visana").click()
    insurance = p.get_by_role("region", name="Versicherung", exact=True)
    button(insurance, re.compile("Bearbeiten Versichertennummer")).wait_for()
    shot(p, "versicherungskarte", insurance)
    relations = p.get_by_role("region", name="Beziehungen", exact=True)
    button(relations, "Beziehung hinzufügen").wait_for()
    shot(p, "bezug", relations)
    shot(p, "dokumentkarte", p.get_by_role("region", name="Dokumente", exact=True))


def visits(p):
    goto(p, "visits?week=2026-11-16")
    shot(p, "mobil")
    button(p, "Leistungen erfassen").first.click()
    p.get_by_role("heading", name="Laut Verordnung").wait_for()
    shot(p, "erfassen")
    p.keyboard.press("Escape")
    button(p, "Vitalwerte erfassen").first.click()
    p.get_by_label("Systolisch (mmHg)").wait_for()
    shot(p, "vital")


def main():
    unknown = set(GROUPS) - GROUP_MAP.keys()
    if unknown:
        raise ValueError(f"Unbekannte Gruppen: {sorted(unknown)}")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROME"),
            args=["--lang=de-CH"],
            env={**os.environ, "LANG": "de_CH.UTF-8"},
        )
        try:
            for name, capture in GROUP_MAP.items():
                if GROUPS and name not in GROUPS:
                    continue
                p = login(browser, name.startswith("pflege"))
                try:
                    capture(p)
                finally:
                    p.context.close()
        finally:
            browser.close()


def team(p):
    goto(p, "settings/team")
    button(p, "Benutzer einladen").click()
    shot(p, "einladen", p.get_by_role("dialog"))
    p.keyboard.press("Escape")
    goto(p, "settings/roles")
    p.get_by_text("Spitex-Pflege", exact=True).first.click()
    shot(p, "pflegerolle")
    goto(p, "settings/profile")
    button(p, "Abmelden").last.scroll_into_view_if_needed()
    shot(p, "konto")
    goto(p, "settings/team")
    row = p.get_by_role("row").filter(has_text="Daniel Moser")
    button(row, re.compile("Pensum von")).click()
    shot(p, "pensum")
    p.keyboard.press("Escape")
    button(row, "Weitere Aktionen").click()
    p.get_by_role("menuitem", name="Deaktivieren").click()
    shot(p, "austritt", p.get_by_role("dialog"))


def orders(p):
    goto(p, "spitex/services")
    rows = p.get_by_role("region", name="Leistungen pro Klientin").get_by_role("row")
    rows.filter(has_text="Begründung nötig").first.get_by_role("checkbox").click()
    rows.filter(has_not_text="Begründung nötig").get_by_role("checkbox").first.click()
    button(p, "Ausgewählte abschliessen (2)").click()
    p.get_by_label("Begründung der Abweichung").fill(
        "Zusätzliche Einsätze nach Spitalaustritt"
    )
    shot(p, "abschluss", p.get_by_role("dialog"))
    button(p.get_by_role("dialog"), "Ausgewählte abschliessen (2)").click()
    shot(p, "fertig")
    p.reload()
    p.get_by_role("region", name="Leistungen pro Klientin").get_by_role(
        "link"
    ).first.click()
    button(p, "Verordnung bearbeiten").click()
    shot(p, "verordnung", p.get_by_role("dialog"))


def record(p):
    goto(p, "spitex/clients")
    p.get_by_role("link", name=re.compile("Anna Gerber")).first.click()
    p.get_by_role("radio", name="Pflege").click()
    p.get_by_role("heading", name="Medikation").wait_for()
    shot(p, "pflege")
    p.get_by_text("Vitalwerte", exact=True).first.scroll_into_view_if_needed()
    p.mouse.move(820, 635)
    p.mouse.wheel(0, 420)
    shot(p, "verlauf")


def planning(p):
    goto(p, "spitex?date=2026-11-30")
    button(p, re.compile("KW .*Entwurf")).click()
    shot(p, "entwurf")
    p.get_by_role("menuitem", name="Woche freigeben").click()
    shot(p, "freigabe", p.get_by_role("dialog"))
    button(p.get_by_role("dialog"), "Woche freigeben").click()
    button(p, re.compile("KW .*Freigegeben")).click()
    shot(p, "sichtbar")


def reserve(p):
    goto(p, "spitex?date=2026-11-24")
    button(p, re.compile("zuweisen an$")).first.click()
    button(p.locator("[data-visit-panel]"), "Springer-Reserve").click()
    dlg = p.get_by_role("dialog", name="Springer-Reserve", exact=True)
    button(dlg, "Reserve festlegen").click()
    for name in ("Daniel Moser", "Ruth Gerber"):
        dlg.get_by_role("combobox", name="Person hinzufügen").click()
        p.get_by_role("option", name=re.compile(name)).click()
    shot(p, "reserve", dlg)
    button(dlg, "Speichern").click()
    button(dlg, "Absage erfassen").click()
    button(p.get_by_role("dialog", name="Absage erfassen"), "Absage erfassen").click()
    shot(p, "absage", dlg)
    button(dlg, "Übernahme bestätigen").click()
    goto(p, "spitex?date=2026-11-30")
    button(p, "Automatisch zuweisen").first.click()
    shot(p, "auto")
    button(p, "Weitere Optionen").click()
    p.get_by_text("Wochenauslastung", exact=True).first.click()
    p.get_by_role("heading", name=re.compile("Auslastung der Woche")).click()
    p.wait_for_timeout(4000)
    shot(p, "last", p.get_by_role("dialog"))


def time(p):
    goto(p, "time")
    p.get_by_role("radio", name="Konten").click()
    shot(p, "konten")
    p.get_by_role("radio", name=re.compile("Team")).click()
    button(p, "Vorherige Woche").click()
    shot(p, "teamzeit")


def new_client(p):
    goto(p, "spitex/clients")
    button(p, "Neue:r Klient:in").click()
    shot(p, "neu", p.get_by_role("dialog"))


def office(p):
    goto(p, "time")
    p.get_by_role("radio", name=re.compile("Team")).click()
    button(p, "Lohnexport").click()
    dialog = p.get_by_role("dialog", name="Lohnexport")
    button(dialog, "Nächster Monat").click()
    dialog.get_by_text("November 2026", exact=True).wait_for()
    shot(p, "lohn", dialog)
    p.keyboard.press("Escape")
    goto(p, "finance/reports")
    shot(p, "buch")
    goto(p, "finance")
    p.get_by_role("row", name=re.compile("2026-0036 Rosa")).click()
    shot(p, "mahnung")
    goto(p, "finance/invoices/new")
    p.get_by_role("combobox").first.click()
    p.get_by_role("option", name=re.compile("Anna Gerber")).first.click()
    p.get_by_label("Beschreibung").first.fill("Begleitung")
    p.get_by_label("Preis CHF").first.fill("45")
    p.get_by_label("Preis CHF").first.blur()
    button(p, "Leistungszeitraum bearbeiten").click()
    p.get_by_label("Leistung von").fill("2026-11-02")
    p.get_by_label("bis", exact=True).fill("2026-11-20")
    shot(p, "entwurfrechnung")


def contracts(p):
    goto(p, "spitex/clients")
    p.get_by_role("link", name=re.compile("Anna Gerber")).first.click()
    button(p, "Vertrag erstellen").click()
    dialog = p.get_by_role("dialog", name="Vertrag erstellen")
    template = dialog.get_by_role("radio", name="Pflegevertrag", exact=True)
    template.press("Space")
    assert template.is_checked()
    shot(p, "vorlage", dialog)
    button(dialog, "Weiter").click()
    details = dialog.get_by_role("group", name="Angaben zum Vertrag")
    examples = {
        "Beginn der Einsätze": "01.12.2026",
        "Aufgaben und Leistungsumfang": "Unterstützung im Haushalt gemäss Beispielplan",
        "Bezugsperson der Spitex": "Fatma Yilmaz",
        "Ort, Zeiten und Häufigkeit": "Zu Hause, montags um 09.00 Uhr",
        "Zugang und Vorgehen": "Klingeln, Ankunft telefonisch avisieren",
        "Meldeweg und Zuständigkeiten": "Änderungen telefonisch an die Einsatzleitung",
        "Abgeklärter Eigenanteil in CHF und Bezugszeitraum": "Musterbetrag CHF 20 für Dezember 2026",
        "Zahlungsbedingungen und Fristen": "Musterfrist 30 Tage ab Rechnung",
        "Kontakt für Rückfragen oder Widerruf": "Einsatzleitung, team@example.ch",
    }
    for label, entry in examples.items():
        details.get_by_role("textbox", name=label, exact=True).fill(entry)
    button(dialog, "Weiter").click()
    dialog.get_by_text(re.compile("3 / 3")).first.wait_for()
    shot(p, "versand", dialog)


def gaps(p):
    goto(p, "spitex/clients")
    button(p, "Filter").click()
    p.get_by_role("checkbox", name="Fehlende Versicherungsangaben").click()
    p.keyboard.press("Escape")
    shot(p, "luecken")
    goto(p, "spitex/clients")
    p.get_by_role("link", name=re.compile("Verena Baumann")).first.click()
    missing = p.get_by_role("region", name="Akte ergänzen")
    shot(p, "check", missing)
    button(missing, "Versichertennummer").click()
    shot(p, "fehlend")


def renewal(p):
    goto(p, "spitex/clients")
    p.get_by_role("link", name=re.compile("Verena Baumann")).first.click()
    prescription = p.get_by_role("region", name="Ärztliche Verordnung")
    shot(p, "frist", prescription)
    button(prescription, "Folgeverordnung").click()
    shot(p, "folge", p.get_by_role("dialog"))


def missing_reports(p):
    goto(p, "spitex/services")
    p.locator("summary").filter(has_text="Einsätze ohne Pflegebericht").click()
    shot(p, "berichte")
    button(p, re.compile("^Bericht erfassen")).first.click()
    panel = p.get_by_role("dialog")
    panel.get_by_role("textbox", name="Pflegebericht").fill(
        "Nachtrag zum Besuch vom 9. November um 07.45 Uhr. Rückmeldung der Klientin ergänzt."
    )
    shot(p, "nachtrag", panel)


def billing(p):
    goto(p, "dashboard")
    group = p.locator("details").filter(has_text="Noch zu verrechnen").first
    group.locator("summary").click()
    action = group.get_by_role("link", name="Einsätze prüfen")
    action.scroll_into_view_if_needed()
    shot(p, "pruefen", group)
    action.click()
    p.get_by_role("main").get_by_text(re.compile("Abrechenbar")).first.wait_for()
    p.get_by_role("main").get_by_role("checkbox").first.check()
    button(p, "Entwurf prüfen (1)").wait_for()
    shot(p, "auswahl")


def work_windows(p):
    def open_week(date):
        goto(p, "spitex?date=" + date)
        button(p, "Weitere Optionen").filter(visible=True).click()
        p.get_by_role("menuitem", name="Wochenauslastung").click()
        overview = p.get_by_role("dialog", name=re.compile("Auslastung der Woche"))
        button(overview, "Kapazität").click()
        button(overview, re.compile("^Besi Morina")).click()
        button(overview, re.compile("Arbeitsfenster für Besi")).click()
        return overview, p.get_by_role("dialog", name="Arbeitsfenster", exact=True)

    week, form = open_week("2026-11-17")
    for day in ("Montag", "Dienstag", "Mittwoch"):
        button(form, re.compile("Zeitfenster am " + day)).click()
        form.get_by_label(re.compile(day + ".*Beginn 1")).fill("07:00")
        form.get_by_label(re.compile(day + ".*Ende 1")).fill("12:00")
    button(form, "Speichern").click()
    form.wait_for(state="hidden")
    p.keyboard.press("Escape")
    week.wait_for(state="hidden")
    week, form = open_week("2026-11-24")
    button(form, "Vorwoche übernehmen").click()
    form.get_by_label(re.compile("Dienstag.*Beginn 1")).fill("07:30")
    form.get_by_label(re.compile("Dienstag.*Beginn 1")).blur()
    shot(p, "arbeitsfenster", form)
    button(form, "Speichern").click()
    form.wait_for(state="hidden")
    week.get_by_text("Freie Zeiten", exact=True).first.wait_for()
    p.get_by_text("Arbeitsfenster gespeichert.", exact=True).wait_for(state="hidden")
    shot(p, "kapazitaet", week)
    p.keyboard.press("Escape")
    week.wait_for(state="hidden")
    button(p, re.compile("Margrit Fischer.*zuweisen an$")).first.click()
    selection = p.locator("[data-visit-panel]")
    selection.get_by_role("heading", name="Empfohlen").wait_for()
    shot(p, "auswahlperson", selection)
    button(selection, "Zuweisen an Besi Morina").click()
    selection.wait_for(state="hidden")
    p.get_by_text(re.compile("Margrit Fischer.*zugewiesen$")).wait_for(
        state="hidden"
    )
    grid = p.get_by_role("grid", name=re.compile("Termine Besi Morina"))
    visit = button(grid, re.compile("08:00.*Margrit Fischer"))
    visit.click()
    p.keyboard.down("Control")
    try:
        for _ in range(9):
            visit.hover()
            p.mouse.wheel(0, -125)
            p.wait_for_timeout(95)
    finally:
        p.keyboard.up("Control")
    visit.scroll_into_view_if_needed()
    shot(p, "zugeteilt")


def export_plans(p):
    goto(p, "calendar?view=team&date=2026-11-24")
    button(p, "Weitere Optionen").filter(visible=True).click()
    p.get_by_role("menuitem", name="Drucken / Exportieren").click()
    d = p.get_by_role("dialog")
    button(d, "Tag").click()
    shot(p, "tagesplan", d)
    d.get_by_role("radio", name=re.compile("^Stundenauswertung")).click()
    button(d, "Woche").click()
    d.get_by_role("checkbox", name=re.compile("Alle Mitarbeitenden")).click()
    for name in ("Fatma Yilmaz", "Daniel Moser"):
        d.get_by_role("checkbox", name=name, exact=True).click()
    shot(p, "personalauszug", d)


def track_limits(p):
    goto(p, "spitex/services")
    p.get_by_role("radio", name="Offen", exact=True).click()
    button(p, re.compile("^KLV-Minuten für David Hofer")).click()
    shot(p, "verbrauch")
    p.keyboard.press("Escape")
    p.locator("summary").filter(has_text="Fehlende Leistungsnachweise").click()
    shot(p, "nachweise")


def compare_sales(p):
    goto(p, "insights")
    shot(p, "monate", p.get_by_role("region", name="Umsatz", exact=True))
    s = p.locator("summary").filter(has_text="Umsatz nach Klient:in")
    s.click()
    detail = s.locator("..")
    detail.locator("details summary").first.click()
    s.evaluate("(s) => s.scrollIntoView({block:'start'})")
    shot(p, "belege")
    goto(p, "finance")
    button(p, "Fällig · Verzug").click()
    shot(p, "verzug")


def dates(p):
    goto(p, "spitex/clients")
    for person, end in (
        ("Verena Baumann", "2026-12-03"),
        ("Anna Gerber", "2026-12-19"),
    ):
        p.get_by_role("link", name=person, exact=True).first.click()
        button(p, "Verordnung bearbeiten").click()
        d = p.get_by_role("dialog")
        d.get_by_label("Gültig bis").fill(end)
        button(d, "Verordnung speichern").click()
        d.wait_for(state="hidden")
        goto(p, "spitex/clients")
    button(p, "Filter").click()
    p.get_by_role("combobox", name="Verordnung (aktive Fälle)").click()
    shot(p, "fristauswahl")
    p.get_by_role("option", name="Endet innert 30 Tagen", exact=True).click()
    p.keyboard.press("Escape")
    p.get_by_text("Noch 10 Tage", exact=True).first.wait_for()
    shot(p, "kontrolle")


def edit_values(p):
    goto(p, "spitex/clients")
    p.get_by_role("link", name="Verena Baumann", exact=True).first.click()
    region = p.get_by_role("region", name="Stammdaten")
    button(region, "Klicken zum Bearbeiten E-Mail-Adresse").click()
    shot(p, "aenderung", region)
    p.keyboard.press("Escape")
    button(region, "«E-Mail-Adresse» kopieren").focus()
    shot(p, "kopieren", region)


def missing_time(p):
    # Advance the demo clock after initialisation, so the two following days lack entries.
    p.clock.set_system_time(datetime.fromisoformat("2026-11-26T09:00:00+00:00"))
    p.goto("about:blank")
    goto(p, "time")
    p.get_by_role("radio", name=re.compile("Team")).click()
    s = p.locator("summary").filter(has_text="Zeiten prüfen")
    s.click()
    shot(p, "fehlt")
    s.locator("..").get_by_role("button", name=re.compile("Soll")).first.click()
    shot(p, "zeitdetail")


def notices(p):
    # Only the two self-hosted services produce these records. Model the results
    # in this throwaway local demo and open both through the regular UI.
    p.evaluate(
        """() => {
            const key = "clinks.workspace.database.v2";
            const data = JSON.parse(localStorage.getItem(key));
            const tenantId = data.tenants.find(t => t.name === "Stille Spitex Seeland").id;
            const userId = data.users.find(u => u.email === "besi@stille.ch").id;
            const stamp = "2026-11-23T09:00:00.000Z";
            const order = data.careOrders.find(o => o.tenantId === tenantId && o.validUntil === "2026-11-30");
            data.notifications.push({
                id: "019e0c44-1890-7262-825c-8e2c6bbdf111",
                tenantId, userId, kind: "plan",
                message: { key: "ui.ws.notification.order_expiring", params: {} },
                href: "/notifications?order=" + order.id,
                read: false, revision: 1, createdAt: stamp, updatedAt: stamp
            });
            const visit = data.appointments.find(a => a.tenantId === tenantId &&
                a.kind === "spitex" && a.status === "done" && a.partyId && a.start.startsWith("2026-11-09"));
            visit.assigneeId = userId;
            data.tasks.unshift({
                ...data.tasks.find(t => t.tenantId === tenantId),
                id: "019e0c44-1890-7262-825c-8e2c6bbdf112",
                reportVisitId: visit.id, reportRecipientId: userId,
                title: "Dokumentation ergänzen", description: "",
                assigneeIds: [userId], labels: [], checklist: [],
                status: "todo", partyId: null, priority: "medium", dueDate: "2026-11-10"
            });
            localStorage.setItem(key, JSON.stringify(data));
        }"""
    )
    p.goto("about:blank")
    goto(p, "notifications")
    p.get_by_text(
        "Eine Verordnung läuft aus. Folgeverordnung prüfen.", exact=True
    ).first.wait_for()
    shot(p, "meldung")
    goto(p, "calendar?view=board&types=tasks")
    p.get_by_text("Dokumentation ergänzen", exact=True).first.click()
    box = p.get_by_role("dialog")
    button(box, "Zugehörigen Einsatz öffnen").wait_for()
    shot(p, "erinnerung", box)


GROUP_MAP = {
    "druck": export_plans,
    "limits": track_limits,
    "umsatz": compare_sales,
    "fristen": dates,
    "kontakte": edit_values,
    "nachtrag": missing_time,
    "auto": notices,
    "luecken": gaps,
    "folge": renewal,
    "berichte": missing_reports,
    "abrechnung": billing,
    "arbeitsfenster": work_windows,
    "buero": office,
    "vertraege": contracts,
    "basis": overview,
    "serien": clients,
    "pflege": visits,
    "zugang": team,
    "abschluss": orders,
    "akte": record,
    "freigabe": planning,
    "reserve": reserve,
    "zeiten": time,
    "neu": new_client,
}
if __name__ == "__main__":
    main()
