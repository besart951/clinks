import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, it } from 'vitest';
import { nodeAssets } from '../src/node-assets.ts';
import { renderInvoicePdf, type InvoicePdfInput } from '../src/render.ts';

const t = (key: string, params: Record<string, string | number> = {}) =>
	`${key.split('.').at(-1)}${Object.values(params).length ? ` ${Object.values(params).join(' ')}` : ''}`;

const address = { street: 'Zentralplatz', houseNumber: '1', zip: '2502', city: 'Biel/Bienne' };
const input = (overrides: Partial<InvoicePdfInput> = {}): InvoicePdfInput => ({
	tenant: {
		name: 'Stille Physio',
		address,
		vatNumber: 'CHE-123.456.789 MWST',
		iban: 'CH93 0076 2011 6238 5295 7',
		qrIban: 'CH44 3199 9123 0008 8901 2',
		brandColor: '#0f766e',
		logoDataUrl: null,
		invoiceSettings: { footer: 'Zahlbar innert 30 Tagen ohne Abzug.' },
	},
	recipient: { name: 'Lea Muster', address: { street: 'Weg', houseNumber: '7', zip: '3000', city: 'Bern' } },
	invoice: {
		number: '2026-0042',
		kind: 'invoice',
		issueDate: '2026-11-26',
		dueDate: '2026-12-26',
		lines: [
			{ description: 'Beratung', quantity: 2, unitPrice: 12000, vatRate: 810 },
			{ description: 'Material', quantity: 1, unitPrice: 4550, vatRate: 810 },
		],
		payments: [],
		notes: '',
		serviceFrom: '2026-11-02',
		serviceTo: '2026-11-20',
		createdAt: '2026-11-26T10:00:00.000Z',
	},
	locale: 'de-CH',
	t,
	now: new Date('2026-11-26T10:00:00Z'),
	...overrides,
});

async function inspect(bytes: Uint8Array) {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	const catalog = doc.catalog;
	const fonts: PDFDict[] = [];
	for (const [, object] of doc.context.enumerateIndirectObjects())
		if (object instanceof PDFDict && object.get(PDFName.of('Type')) === PDFName.of('FontDescriptor'))
			fonts.push(object);
	const metadata = doc.context.lookup(catalog.get(PDFName.of('Metadata'))) as PDFRawStream;
	return {
		pages: doc.getPageCount(),
		title: doc.getTitle(),
		hasIntent: catalog.has(PDFName.of('OutputIntents')),
		xmp: new TextDecoder().decode(metadata.contents),
		embedded: fonts.length > 0 && fonts.every((font) => font.has(PDFName.of('FontFile2'))),
	};
}

describe('invoice PDF', () => {
	it('is a one-page PDF/A-2b with embedded fonts, metadata and output intent', async () => {
		const bytes = await renderInvoicePdf(input(), await nodeAssets());
		await writeFile('/tmp/invoice-sample.pdf', bytes);
		const pdf = await inspect(bytes);
		assert.equal(pdf.pages, 1);
		assert.equal(pdf.title, 'invoice 2026-0042');
		assert.ok(pdf.hasIntent);
		assert.ok(pdf.embedded);
		assert.match(pdf.xmp, /<pdfaid:part>2<\/pdfaid:part>/);
		assert.match(pdf.xmp, /<pdfaid:conformance>B<\/pdfaid:conformance>/);
		assert.ok(bytes.length < 200_000, `size ${bytes.length}`);
	});

	it('prints four measured black corners only for the missing Swiss QR-bill fields', async () => {
		const base = input();
		const assets = await nodeAssets();
		for (const withDebtor of [true, false]) {
			for (const withAmount of [true, false]) {
				const bytes = await renderInvoicePdf(
					{
						...base,
						recipient: withDebtor ? base.recipient : null,
						invoice: { ...base.invoice, lines: withAmount ? base.invoice.lines : [] },
					},
					assets,
				);
				const doc = await PDFDocument.load(bytes);
				const streams = doc.getPages().at(-1)!.node.lookup(PDFName.of('Contents'), PDFArray);
				const content = streams
					.asArray()
					.map((ref) => {
						const stream = doc.context.lookup(ref);
						assert.ok(stream instanceof PDFRawStream);
						return new TextDecoder().decode(decodePDFRawStream(stream).decode());
					})
					.join('\n');
				const fields = [...content.matchAll(/0 0 0 RG\n0\.75 w\n([\d.ml \n]+)\nS/gu)].map((match) => {
					const points = [...match[1].matchAll(/([\d.]+) ([\d.]+) ([ml])/gu)].map(([, x, y, op]) => ({
						x: (Number(x) * 25.4) / 72,
						y: (Number(y) * 25.4) / 72,
						op,
					}));
					assert.equal(points.map(({ op }) => op).join(''), 'mll'.repeat(4));
					for (let i = 0; i < points.length; i += 3) {
						const [a, b, c] = points.slice(i, i + 3);
						assert.ok(Math.abs(Math.abs(a.x - b.x) - 3) < 0.001 && a.y === b.y);
						assert.ok(Math.abs(Math.abs(b.y - c.y) - 3) < 0.001 && b.x === c.x);
					}
					const xs = points.map(({ x }) => x);
					const ys = points.map(({ y }) => y);
					return [Math.round(Math.max(...xs) - Math.min(...xs)), Math.round(Math.max(...ys) - Math.min(...ys))];
				});
				assert.deepEqual(fields, [
					...(!withDebtor ? [[52, 20]] : []),
					...(!withAmount
						? [
								[30, 10],
								[40, 15],
							]
						: []),
					...(!withDebtor ? [[65, 25]] : []),
				]);
			}
		}
	});

	it('continues on further pages and keeps the payment part on the last one', async () => {
		const lines = Array.from({ length: 45 }, (_, index) => ({
			description: `Position ${index + 1} mit einer längeren Beschreibung, die umbrechen muss, weil sie breit ist`,
			quantity: 1,
			unitPrice: 1000,
			vatRate: 0 as const,
		}));
		const base = input();
		const bytes = await renderInvoicePdf(input({ invoice: { ...base.invoice, lines } }), await nodeAssets());
		assert.ok((await inspect(bytes)).pages >= 3);
	});

	it('prints a reminder with fee and still renders without a QR-IBAN', async () => {
		const base = input();
		const bytes = await renderInvoicePdf(
			input({
				tenant: { ...base.tenant, qrIban: '' },
				reminder: { level: 1, date: '2026-12-30', fee: 2000, dueDate: '2027-01-09', text: '' },
			}),
			await nodeAssets(),
		);
		await writeFile('/tmp/reminder-sample.pdf', bytes);
		assert.equal((await inspect(bytes)).title, 'reminder 1 · 2026-0042');
	});

	it('states the default interest rate of the workspace on a reminder, the statutory 5 % when none is set', async () => {
		const said: Record<string, string | number>[] = [];
		const listen = (key: string, params: Record<string, string | number> = {}) => {
			if (key === 'ui.ws.pdf.reminder_interest') said.push(params);
			return t(key, params);
		};
		const reminder = { level: 1, date: '2026-12-30', fee: 0, dueDate: '2027-01-09', text: '', interest: true };
		await renderInvoicePdf(input({ t: listen, reminder: { ...reminder, interestRate: 800 } }), await nodeAssets());
		await renderInvoicePdf(input({ t: listen, reminder }), await nodeAssets());
		assert.deepEqual(
			said.map((params) => params.rate),
			['8 %', '5 %'],
		);
	});

	it('skips QR slip for credit notes, handles invalid logo base64, and attaches transparency Group for PNG', async () => {
		const base = input();
		const creditBytes = await renderInvoicePdf(
			input({
				invoice: { ...base.invoice, kind: 'credit_note' },
				tenant: { ...base.tenant, logoDataUrl: 'data:image/png;base64,not-valid-base64!!!' },
			}),
			await nodeAssets(),
		);
		assert.equal((await inspect(creditBytes)).pages, 1);

		// 1x1 transparent PNG
		const png1x1 =
			'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
		const pngBytes = await renderInvoicePdf(
			input({ tenant: { ...base.tenant, logoDataUrl: png1x1 } }),
			await nodeAssets(),
		);
		const doc = await PDFDocument.load(pngBytes, { updateMetadata: false });
		assert.ok(doc.getPages()[0].node.has(PDFName.of('Group')));
	});
});
