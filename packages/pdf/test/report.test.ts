import { nodeFonts } from '../src/node-fonts.ts';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { renderReport, type ReportDocument } from '../src/report.ts';

const report = (rows: number, newPage = false): ReportDocument => ({
	organisation: 'Spitex Seeland',
	title: 'Tourenplan',
	subtitle: 'Woche 48 · 23.11.–29.11.2026',
	landscape: false,
	empty: 'Keine Einsätze',
	printed: 'Gedruckt am 29.11.2026',
	page: (page, pages) => `Seite ${page} von ${pages}`,
	tables: ['Fatma Yilmaz', 'Ruth Gerber'].map((heading) => ({
		heading,
		newPage,
		columns: [
			{ label: 'Datum', width: 1 },
			{ label: 'Zeit', width: 1 },
			{ label: 'Klient', width: 2 },
			{ label: 'Notiz', width: 3 },
		],
		rows: Array.from({ length: rows }, (_, index) => [
			'Mo 23.11.',
			'08:00–08:30',
			`Klient ${index}`,
			'Eine lange Notiz, die in der Spalte auf mehrere Zeilen umbricht, weil sie nicht hineinpasst.',
		]),
		total: ['', '', 'Total', '3:30'],
	})),
});

describe('report PDF', () => {
	it('flows long tables over several pages', async () => {
		const pdf = await PDFDocument.load(await renderReport(report(60), await nodeFonts()), { updateMetadata: false });
		expect(pdf.getPageCount()).toBeGreaterThan(2);
		expect(pdf.getTitle()).toBe('Tourenplan – Woche 48 · 23.11.–29.11.2026');
	});

	it('keeps a single long visit note within the printable area across A4 landscape pages', async () => {
		const plan = report(1);
		plan.landscape = true;
		plan.tables = plan.tables.slice(0, 1);
		plan.tables[0].rows[0][3] = Array.from({ length: 90 }, (_, i) => `Zeile ${i}`).join('\n');
		const pdf = await PDFDocument.load(await renderReport(plan, await nodeFonts()));
		expect(pdf.getPageCount()).toBe(3);
	});

	it('starts a table on its own page when asked', async () => {
		const pdf = await PDFDocument.load(await renderReport(report(2, true), await nodeFonts()));
		expect(pdf.getPageCount()).toBe(2);
	});
});

it('flows a long total across pages without overwriting the footer', async () => {
	const plan = report(1);
	plan.landscape = true;
	plan.tables = plan.tables.slice(0, 1);
	plan.tables[0].total = ['', '', 'Total', Array.from({ length: 90 }, (_, i) => 'Zeile ' + i).join('\n')];
	const pdf = await PDFDocument.load(await renderReport(plan, await nodeFonts()));
	expect(pdf.getPageCount()).toBe(3);
});
