import { PDFDocument, PDFPage, StandardFonts } from 'pdf-lib';
import { expect, it, vi } from 'vitest';
import { formatters } from '../src/formatting.ts';
import { margin, mm } from '../src/layout.ts';
import { PageWriter } from '../src/page-writer.ts';
import { drawLines } from '../src/positions.ts';

it('continues an individual line description above the footer, printing the amount only once', async () => {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const writer = new PageWriter(doc, { regular: font, bold: font });
	const text = vi.spyOn(PDFPage.prototype, 'drawText');
	const format = formatters('de-CH');
	const paragraphs = Array.from({ length: 130 }, (_, i) => 'Leistung ' + i);
	const description = [...paragraphs, 'Q'.repeat(180)].join('\n');
	try {
		drawLines(writer, [{ description, quantity: 2, unitPrice: 550, vatRate: 0 }], (key) => key, format);
		const calls = text.mock.calls;
		expect(doc.getPageCount()).toBe(3);
		expect(calls.filter(([value]) => value === 'position')).toHaveLength(3);
		expect(calls.filter(([value]) => value === format.money(1100))).toHaveLength(1);
		expect(calls.filter(([value]) => value.startsWith('Leistung')).map(([value]) => value)).toEqual(paragraphs);
		const fragments = calls.filter(([value]) => value.startsWith('Q'));
		expect(fragments.length).toBeGreaterThan(1);
		expect(fragments.map(([value]) => value).join('')).toEqual('Q'.repeat(180));
		for (const [value, options] of fragments)
			expect(font.widthOfTextAtSize(value, options!.size!)).toBeLessThanOrEqual(86 * mm);
		expect(Math.min(...calls.map(([, options]) => options?.y ?? 0))).toBeGreaterThanOrEqual(margin + 8 * mm);
	} finally {
		text.mockRestore();
	}
});
