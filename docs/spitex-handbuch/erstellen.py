"""Die drei PDFs erzeugen und Navigation, Seitenumfang und Bildbestand kontrollieren."""

import shutil
from pathlib import Path

from pypdf import PdfReader

import handbuch
import kurz
from layout import HERE, ROOT, USED, fonts

JOBS = [
    ("Inhaberhandbuch", handbuch.render, handbuch.COUNT),
    ("Schnelluebersicht", kurz.finder, 2),
    ("Checklisten", kurz.checklists, 4),
]


def check(path: Path, count: int):
    doc = PdfReader(path, strict=True)
    assert len(doc.pages) == count
    destinations = {
        page.indirect_reference.idnum: n for n, page in enumerate(doc.pages, 1)
    }
    links = {}
    fields = doc.get_fields() or {}
    widgets = set()
    for i, page in enumerate(doc.pages, 1):
        assert page.extract_text().strip(), f"Leere Seite {i}"
        assert (page.mediabox.width > page.mediabox.height) == (count == handbuch.COUNT)
        links[i] = []
        for ref in page.get("/Annots", []):
            link = ref.get_object()
            x, y, x2, y2 = link["/Rect"]
            assert 0 <= x < x2 <= page.mediabox.width
            assert 0 <= y < y2 <= page.mediabox.height
            if link["/Subtype"] == "/Widget":
                name = link["/T"]
                assert name.startswith(f"blatt_{i}_") and name not in widgets
                widgets.add(name)
                field = fields[name]
                assert field["/TU"] and link["/F"] & 4 and "/N" in link["/AP"]
                assert link["/V"] == field["/V"]
                if "_aufgabe_" in name:
                    assert (
                        field["/FT"] == "/Btn" and field["/V"] == link["/AS"] == "/Off"
                    )
                    assert {"/Off", "/Yes"} <= set(link["/AP"]["/N"])
                else:
                    assert field["/FT"] == "/Tx" and field["/V"] == ""
                continue
            assert link["/Subtype"] == "/Link"
            links[i].append(destinations[link["/Dest"][0].idnum])
        if i < count:
            assert i + 1 in links[i]
        if i > 1:
            assert i - 1 in links[i]
    assert widgets == set(fields)
    assert len(widgets) == (4 * (9 + 5) if count == 4 else 0)
    if count == handbuch.COUNT:
        assert count == 60
        assert len(handbuch.FIRST) == 16
        assert handbuch.INDEX in links[2]
        assert links[2][1:17] == list(handbuch.FIRST.values())
        assert all(
            handbuch.INDEX in links[i]
            for i in range(3, count + 1)
            if i != handbuch.INDEX
        )
        targets = [
            handbuch.page_starting_with(prefix)
            for _, links_group in handbuch.SHORTCUTS
            for _, prefix in links_group
        ]
        assert len(set(targets)) == 16
        assert links[handbuch.INDEX][1:17] == targets
        assert [target for i in (3, 4) for target in links[i][2:7]] == [
            item[-1] for item in handbuch.FLOW
        ]
        assert all(2 in links[i] for i in range(3, count + 1))
        assert len([item for item in doc.outline if isinstance(item, list)]) == 16
        chapters = [item for item in doc.outline[2:] if not isinstance(item, list)]
        assert [x.title for x in chapters] == [
            f"{n:02}    /    {name}" for n, name in enumerate(handbuch.CHAPTERS, 1)
        ]
        assert [doc.get_destination_page_number(x) + 1 for x in chapters] == list(
            handbuch.FIRST.values()
        )
        sections = [item for item in doc.outline if isinstance(item, list)]
        assert [
            doc.get_destination_page_number(item) + 1
            for section in sections
            for item in section
        ] == list(range(3, count + 1))
        ranges = [
            page
            for _, entries in kurz.FINDER
            for _, _, bounds in entries
            for page in range(int(bounds.split("–")[0]), int(bounds.split("–")[-1]) + 1)
        ]
        assert ranges == list(range(6, count + 1))
        assert all(
            3 <= n <= count
            for _, _, groups in kurz.CHECKS
            for _, rows in groups
            for _, n in rows
        )
        for n, p in enumerate(handbuch.PAGES, 3):
            assert p[1] in doc.pages[n - 1].extract_text()
    print(
        f"{path.name} · {count} Seiten · {sum(map(len, links.values()))} interne Links"
    )


def main():
    fonts()
    target = HERE / "ausgabe"
    export = ROOT / "output/pdf"
    for folder in [target, export]:
        folder.mkdir(parents=True, exist_ok=True)
    for name, build, count in JOBS:
        path = target / f"CLinks-Spitex-{name}.pdf"
        build(path)
        check(path, count)
        shutil.copyfile(path, export / path.name)
    unused = {p.stem for p in (HERE / "bilder").glob("*.png")} - USED
    if unused:
        raise ValueError(f"Nicht verwendete Bilder: {sorted(unused)}")


if __name__ == "__main__":
    main()
