"""Drucklayout mit vermessenen Texten und verlinkten Seiten. Alle Masse in Punkt ab oben links."""

import math
import tempfile
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image
from reportlab import rl_config
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as PDFont
from reportlab.pdfgen.canvas import Canvas

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FONT = (
    ROOT
    / "apps/web/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"
)
INK, BLUE, GREEN, AMBER = "#112741", "#164ECE", "#006E62", "#A44712"
GREY, RULE, PAPER, PALE, MINT, CREAM, WHITE = (
    "#465D73",
    "#D3E0EC",
    "#F1F6FA",
    "#EAF1FF",
    "#E3F5EE",
    "#FFF1DD",
    "#FFFFFF",
)
NORMAL, BOLD, HEAVY = "Geist", "GeistSB", "GeistB"
USED = set()


def fonts():
    rl_config.useA85 = False  # Binary streams keep large screenshot PDFs compact.
    with tempfile.TemporaryDirectory() as work:
        for face, weight in [(NORMAL, 435), (BOLD, 605), (HEAVY, 740)]:
            font = instantiateVariableFont(TTFont(FONT), {"wght": weight})
            # Keep the source font date so rebuilding unchanged pages produces identical PDFs.
            font.recalcTimestamp = False
            font.flavor = None
            for name in font["name"].names:
                if name.nameID == 6:
                    name.string = face.encode(name.getEncoding())
            file = Path(work) / (face + ".ttf")
            font.save(file)
            pdfmetrics.registerFont(PDFont(face, str(file)))


class Book:
    def __init__(self, path, title, count, portrait=False, *, index=None):
        self.w, self.h = A4 if portrait else landscape(A4)
        self.c = Canvas(
            str(path),
            pagesize=(self.w, self.h),
            invariant=True,
            pageCompression=1,
            lang="de-CH",
        )
        self.c.setTitle("CLinks Spitex | " + title)
        self.c.setAuthor("CLinks")
        self.c.setCreator("CLinks Dokumentation")
        self.c.showOutline()
        self.n = 0
        self.count = count
        self.index = index
        self.name = title

    def box(self, x, y, w, h, fill=WHITE, r=0, edge=None, lw=0.7):
        self.c.setLineWidth(lw)
        self.c.setFillColor(HexColor(fill))
        if edge:
            self.c.setStrokeColor(HexColor(edge))
        self.c.roundRect(x, self.h - y - h, w, h, r, stroke=int(bool(edge)), fill=1)

    def line(self, x, y, x1, y1, col=RULE, lw=0.8):
        self.c.setLineWidth(lw)
        self.c.setStrokeColor(HexColor(col))
        self.c.line(x, self.h - y, x1, self.h - y1)

    def txt(self, x, y, s, size=11, face=NORMAL, col=INK, align="left", limit=None):
        # y is the top of the type area, not the baseline
        w = pdfmetrics.stringWidth(s, face, size)
        if limit and w > limit + 0.1:
            raise ValueError(f"{self.name} S. {self.n} «{s}» {w:.1f} > {limit:.1f}")
        if align == "center":
            x -= w / 2
        elif align == "right":
            x -= w
        if x < 0 or x + w > self.w or y + size > self.h:
            raise ValueError(f"Ausserhalb der Seite {self.n}: {s}")
        self.c.setFont(face, size)
        self.c.setFillColor(HexColor(col))
        self.c.drawString(x, self.h - y - size * 0.81, s)
        return w

    def text(self, x, y, w, s, size=11.4, leading=15.2, lines=4, face=NORMAL, col=GREY):
        result = []
        for part in s.split("\n"):
            row = ""
            for word in part.split():
                trial = (row + " " + word).strip()
                if pdfmetrics.stringWidth(trial, face, size) > w and row:
                    result.append(row)
                    row = word
                else:
                    row = trial
            result.append(row)
        if len(result) > lines:
            raise ValueError(f"{self.name} S. {self.n}, zu viele Zeilen {result}")
        for row in result:
            self.txt(x, y, row, size, face, col, limit=w)
            y += leading

    def link(self, x, y, w, h, target):
        self.c.linkRect(
            "",
            str(target),
            (x, self.h - y - h, x + w, self.h - y),
            relative=0,
            thickness=0,
        )

    def dot(self, x, y, num, r=10, col=BLUE):
        self.c.setFillColor(HexColor(col))
        self.c.setStrokeColor(HexColor(WHITE))
        self.c.setLineWidth(1.25)
        self.c.circle(x, self.h - y, r, fill=1, stroke=1)
        self.txt(x, y - r * 0.56, str(num), r * 1.03, HEAVY, WHITE, "center")

    def arrow(self, x, y, x2, y2, col=BLUE, lw=1.7):
        a = math.atan2(y2 - y, x2 - x)
        for color, width in [(WHITE, lw + 2), (col, lw)]:
            self.line(x, y, x2, y2, color, width)
            for angle in [a - 0.55, a + 0.55]:
                self.line(
                    x2,
                    y2,
                    x2 - 5 * math.cos(angle),
                    y2 - 5 * math.sin(angle),
                    color,
                    width,
                )

    def image(self, name, x, y, w, h, crop=None, pins=(), frame=True):
        # Crops use coordinates on a preview 476 × 327, aspect ratio preserved.
        file = HERE / "bilder" / (name + ".png")
        if name.startswith("mobile-"):
            file = HERE.parent / "prototypes" / (name + ".png")
        else:
            USED.add(name)
        with Image.open(file) as f:
            k = min(476 / f.width, 327 / f.height)
            iw, ih = f.width * k, f.height * k
        a, b, end, bottom = crop or (0, 0, iw, ih)
        if a < 0 or b < 0 or end > iw + 1 or bottom > ih + 1:
            raise ValueError(f"{name} {crop} ausserhalb von {iw:.1f} × {ih:.1f}")
        scale = min(w / (end - a), h / (bottom - b))
        dw, dh = (end - a) * scale, (bottom - b) * scale
        x += (w - dw) / 2
        y += (h - dh) / 2
        if frame:
            self.box(x - 1, y + 2, dw + 2, dh + 1, "#DEE8F1", 6)
            self.box(x - 1, y - 1, dw + 2, dh + 2, WHITE, 6, RULE)
        self.c.saveState()
        clip = self.c.beginPath()
        clip.roundRect(x, self.h - y - dh, dw, dh, 5)
        self.c.clipPath(clip, stroke=0)
        self.c.drawImage(
            str(file),
            x - a * scale,
            self.h - y - (ih - b) * scale,
            iw * scale,
            ih * scale,
        )
        self.c.restoreState()
        for i, pin in enumerate(pins, 1):
            px, py, side, *custom = pin
            if not (a <= px <= end and b <= py <= bottom):
                raise ValueError(f"Markierung ausserhalb des Bildes: {name} {pin}")
            tx, ty = x + (px - a) * scale, y + (py - b) * scale
            dx, dy = (
                29 * (("r" in side) - ("l" in side)),
                29 * (("d" in side) - ("u" in side)),
            )
            self.arrow(tx + dx, ty + dy, tx, ty)
            self.dot(tx + dx, ty + dy, custom[0] if custom else i)

    def begin(self, title, chapter=None, path="", parent=False):
        self.n += 1
        self.c.bookmarkPage(str(self.n))
        if parent:
            destination = f"chapter-{self.n}"
            self.c.bookmarkPage(destination)
            self.c.addOutlineEntry(chapter, destination, 0, closed=True)
        self.c.addOutlineEntry(title, str(self.n), 1 if chapter else 0)
        if not chapter:
            return
        self.txt(32, 18, "CLinks", 14, HEAVY, BLUE)
        self.txt(90, 20, "Spitex", 11, BOLD)
        self.line(140, 18, 140, 32)
        self.txt(153, 20, chapter, 10, BOLD, GREY)
        if self.index and self.n != self.index:
            self.txt(704, 20, "Schnellzugriff", 10, BOLD, BLUE, "right")
            self.link(616, 12, 94, 26, self.index)
            self.line(719, 18, 719, 32)
        self.txt(809, 20, "Alle Kapitel", 10, BOLD, BLUE, "right")
        for i in range(3):
            self.line(736, 22 + i * 3.4, 744, 22 + i * 3.4, BLUE, 1)
        self.link(733, 12, 80, 26, 2)
        self.line(32, 44, 810, 44)
        self.txt(32, 57, title, 25, HEAVY, INK, limit=778)
        self.txt(33, 93, path, 11.5, BOLD, BLUE, limit=777)

    def end(self, plain=False):
        if not plain:
            y = self.h - 33
            self.line(32, y, self.w - 32, y)
            self.txt(
                32,
                y + 11,
                self.name + "    /    CLinks Spitex     ·     Dezember 2026",
                9,
                BOLD,
                GREY,
            )
            mid = self.w - 92
            if self.n > 1:
                self.arrow(mid - 37, y + 16, mid - 50, y + 16, BLUE, 1.2)
                self.link(mid - 58, y + 2, 27, 28, self.n - 1)
            self.txt(
                mid,
                y + 10,
                f"{self.n:02}   /   {self.count:02}",
                10,
                BOLD,
                INK,
                "center",
            )
            if self.n < self.count:
                self.arrow(mid + 37, y + 16, mid + 50, y + 16, BLUE, 1.2)
                self.link(mid + 30, y + 2, 28, 28, self.n + 1)
        self.c.showPage()

    def save(self):
        assert self.n == self.count
        self.c.save()

    def note(self, note):
        kind, s = note.split("|", 1)
        fg, bg = {
            "Tipp": (GREEN, MINT),
            "Gut zu wissen": (BLUE, PALE),
            "Achtung": (AMBER, CREAM),
            "Wichtig": (AMBER, CREAM),
        }[kind]
        self.box(32, 492, 778, 55, bg, 7)
        self.box(32, 492, 4, 55, fg, 2)
        self.txt(48, 513, kind, 11.6, HEAVY, fg)
        self.line(145, 504, 145, 535, fg, 0.5)
        self.text(
            160,
            505 if pdfmetrics.stringWidth(s, NORMAL, 11.4) > 630 else 513,
            630,
            s,
            11.4,
            15,
            2,
            col=INK,
        )

    def guide(self, photo, steps):
        self.box(32, 122, 511, 352, PAPER, 10)
        assert len(steps) == 3
        views = photo if isinstance(photo, list) else [(*photo, (46, 136, 483, 324))]
        for name, crop, pins, bounds in views:
            self.image(name, *bounds, crop, pins)
        for i, (label, body) in enumerate(steps):
            y = 135 + 116 * i
            self.dot(572, y + 7, i + 1, 11)
            self.txt(592, y, label, 13.1, HEAVY, limit=218)
            self.text(592, y + 23, 218, body, 11.4, 15.1, 5)
            if i < 2:
                self.line(563, y + 97, 810, y + 97)

    def compare(self, panels):
        w = (778 - (len(panels) - 1) * 18) / len(panels)
        for i, (name, crop, label, body) in enumerate(panels):
            x = 32 + i * (w + 18)
            self.box(x, 122, w, 229, PAPER, 9)
            self.image(name, x + 10, 132, w - 20, 207, crop)
            self.dot(x + 11, 377, i + 1, 11)
            self.txt(x + 30, 370, label, 13.5, HEAVY, limit=w - 31)
            self.text(x, 397, w, body, 11.6, 16, 5)
