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
    button(p, "Beziehung hinzufügen").scroll_into_view_if_needed()
    p.mouse.move(580, 660)
    p.mouse.wheel(0, 500)
    shot(p, "bezug")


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
    button(p, "Springer-Reserve").first.click()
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
    shot(p, "lohn", p.get_by_role("dialog"))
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
    button(p, "Branchen-Vorlagen anlegen").click()
    p.get_by_text("Pflegevertrag", exact=True).last.click()
    shot(p, "vorlage", p.get_by_role("dialog"))
    button(p, "Weiter").last.click()
    shot(p, "versand", p.get_by_role("dialog"))


GROUP_MAP = {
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
