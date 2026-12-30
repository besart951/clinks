import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFArray, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';
import type { ContractDocumentNode } from '@clinks/domain/contracts';
import { nodeContractAssets } from '../src/node-assets.ts';
import {
	renderEditorContractPdf,
	appendAuditCertificatePage,
	renderOverlayContractPdf,
	validateUploadedBasePdf,
	sanitizeBasePdf,
} from '../src/index.ts';
import { displayTransform } from '../src/overlay.ts';
import { sha256 } from '../src/pdf-input.ts';
import type { ContractEditorPdfInput } from '../src/model.ts';
const p = (text: string): ContractDocumentNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const input: ContractEditorPdfInput = {
	title: 'Testvertrag',
	locale: 'de-CH',
	documentJson: { type: 'doc', content: [p('äöüÄÖÜéàè')] },
	fields: [],
};
async function text(bytes: Uint8Array) {
	const proxy = await getDocumentProxy(bytes.slice());
	try {
		return (await extractText(proxy, { mergePages: false })).text;
	} finally {
		await proxy.cleanup();
	}
}
async function base(rotation = 0) {
	const d = await PDFDocument.create();
	const page = d.addPage([400, 600]);
	page.setCropBox(10, 20, 300, 500);
	page.setRotation(degrees(rotation));
	page.drawText('Original');
	return d;
}
describe('contract rendering', () => {
	it('keeps every line of a field label and its value on the same page', async () => {
		const field = {
			id: 'name',
			type: 'text' as const,
			roleKey: 'guest',
			required: true,
			label: 'Name\nVorname\nPraxis\nOrt\nDatum',
		};
		const bytes = await renderEditorContractPdf(
			{
				...input,
				documentJson: {
					type: 'doc',
					content: [
						...Array.from({ length: 35 }, (_, i) => p('Zeile ' + (i + 1))),
						{ type: 'contractField', attrs: { id: field.id } },
					],
				},
				fields: [field],
				values: { name: 'Langer Feldinhalt' },
			},
			await nodeContractAssets(),
		);
		const pages = await text(bytes);
		expect(pages).toHaveLength(2);
		expect(pages[0]).toContain('Zeile 35');
		expect(pages[0]).not.toContain('Vorname');
		for (const line of [...field.label.split('\n'), 'Langer Feldinhalt']) expect(pages[1]).toContain(line);
	});

	it('rejects a field block taller than the content area even when just the value fits', async () => {
		await expect(
			renderEditorContractPdf(
				{
					...input,
					layout: { margin: 140 },
					fields: [{ id: 'name', type: 'text', roleKey: 'guest', required: true, label: 'A\n'.repeat(46) + 'B' }],
					values: { name: 'Test' },
				},
				await nodeContractAssets(),
			),
		).rejects.toThrow('error.ws.contract_field_overflow');
	});

	it('walks nested list and inline field blocks in order and appends only missing fields', async () => {
		const field = { type: 'text' as const, roleKey: 'guest', required: true };
		const item = {
			type: 'listItem',
			content: [
				{
					type: 'paragraph',
					content: [
						{ type: 'text', text: 'Beginn' },
						{ type: 'contractField', attrs: { id: 'first' } },
						{ type: 'text', text: 'Weiter' },
					],
				},
				{ type: 'bulletList', content: [{ type: 'listItem', content: [p('Zusatz')] }] },
			],
		};
		const bytes = await renderEditorContractPdf(
			{
				...input,
				documentJson: {
					type: 'doc',
					content: [
						{ type: 'orderedList', attrs: { start: 3 }, content: [item] },
						{ type: 'horizontalRule' },
						{ type: 'pageBreak' },
						p('Schluss'),
					],
				},
				fields: [
					{ ...field, id: 'first', label: 'Person' },
					{ ...field, id: 'last', label: 'Ort' },
				],
				values: { first: 'Alex', last: 'Bern' },
			},
			await nodeContractAssets(),
		);
		const pages = await text(bytes);
		expect(pages).toHaveLength(2);
		expect(pages[0]).toMatch(/3\.\s*Beginn.*Person.*Alex.*Weiter.*Zusatz/s);
		expect(pages[1]).toMatch(/Schluss.*Ort.*Bern/s);
		expect(pages[1]).not.toContain('Alex');
	});
	it('does not leave the header alone if the first row fits on a fresh page', async () => {
		const row = (type: string, text: string) => ({ type: 'tableRow', content: [{ type, content: [p(text)] }] });
		const bytes = await renderEditorContractPdf(
			{
				...input,
				documentJson: {
					type: 'doc',
					content: [
						...Array.from({ length: 34 }, (_, i) => p('Zeile ' + (i + 1))),
						{
							type: 'table',
							content: [
								row('tableHeader', 'Kopfzeile'),
								row('tableCell', 'Erste\nZweite\nDritte\nVierte\nFünfte\nSechste'),
							],
						},
					],
				},
			},
			await nodeContractAssets(),
		);
		const pages = await text(bytes);
		expect(pages).toHaveLength(2);
		expect(pages[0]).not.toContain('Kopfzeile');
		expect(pages[1]).toMatch(/Kopfzeile.*Erste.*Sechste/s);
	});

	it('continues a single oversize row and repeats its header without duplicating lines', async () => {
		const row = (type: string, text: string) => ({ type: 'tableRow', content: [{ type, content: [p(text)] }] });
		const entries = Array.from({ length: 144 }, (_, i) => 'Artikel-' + String(i + 1).padStart(3, '0'));
		const bytes = await renderEditorContractPdf(
			{
				...input,
				documentJson: {
					type: 'doc',
					content: [{ type: 'table', content: [row('tableHeader', 'Leistung'), row('tableCell', entries.join('\n'))] }],
				},
			},
			await nodeContractAssets(),
		);
		const pages = await text(bytes);
		expect(pages.length).toBeGreaterThan(2);
		expect(pages.every((page) => page.includes('Leistung'))).toBe(true);
		expect(pages.flatMap((page) => page.match(/Artikel-\d+/g) ?? [])).toEqual(entries);
	});
	it('preserves accents and repeats the table header after pagination', async () => {
		const row = (type: string, s: string) => ({
			type: 'tableRow',
			content: [
				{ type, content: [p(s)] },
				{ type, content: [p('Zürich')] },
			],
		});
		const doc = {
			...input.documentJson,
			content: [
				p('äöüÄÖÜéàè'),
				{
					type: 'table',
					content: [
						row('tableHeader', 'Leistung'),
						...Array.from({ length: 100 }, (_, i) => row('tableCell', 'Position ' + i)),
					],
				},
			],
		};
		const bytes = await renderEditorContractPdf({ ...input, documentJson: doc }, await nodeContractAssets());
		const pages = await text(bytes);
		expect(pages.length).toBeGreaterThan(1);
		expect(pages[0]).toContain('äöüÄÖÜéàè');
		expect(pages.every((page) => page.includes('Leistung'))).toBe(true);
		expect(pages.at(-1)).toContain('Position 99');
	});
	it('uses vector curves and embedded handwriting, and appends evidence for the exact rendered bytes', async () => {
		const assets = await nodeContractAssets(),
			f = { type: 'signature' as const, roleKey: 'gast', required: true, label: 'Visum' };
		const bytes = await renderEditorContractPdf(
			{
				...input,
				fields: [
					{ ...f, id: 'a' },
					{ ...f, id: 'b' },
				],
				values: {
					a: {
						kind: 'drawn',
						strokes: [
							[
								{ x: 0.1, y: 0.1 },
								{ x: 0.4, y: 0.9 },
								{ x: 0.9, y: 0.1 },
							],
						],
					},
					b: { kind: 'typed', name: 'Léa' },
				},
			},
			assets,
		);
		const doc = await PDFDocument.load(bytes);
		const streams = doc.getPage(0).node.lookup(PDFName.of('Contents'), PDFArray);
		expect(new TextDecoder().decode(decodePDFRawStream(streams.lookup(0, PDFRawStream)).decode())).toMatch(
			/\d+\.?\d* c\s/,
		);
		expect((await text(bytes))[0]).toContain('Léa');
		const sealed = await appendAuditCertificatePage(
			bytes,
			{
				id: 'Test-123',
				title: 'Probe',
				version: 3,
				issuedAt: '2026-12-01T10:00:00Z',
				completedAt: '2026-12-01T11:00:00Z',
				locale: 'de-CH',
				provider: 'EES / CLinks',
				signers: [
					{
						role: 'Gast',
						name: 'Léa',
						email: 'test@example.invalid',
						status: 'signed',
						place: 'Köniz',
						signatureType: 'drawn',
						otpVerified: true,
						signedAt: '2026-12-01T11:00:00Z',
						ipHash: 'def',
						signatureSha256: '123abc',
					},
				],
			},
			assets,
		);
		const evidence = (await text(sealed)).slice(1).join(' ');
		for (const s of [
			'Test-123',
			'Probe',
			'Léa',
			'Köniz',
			'EES / CLinks',
			'test@example.invalid',
			'Gezeichnet',
			'Bestätigt',
			'12:00',
			'def',
			'123abc',
		])
			expect(evidence).toContain(s);
		expect(evidence.replace(/\s/g, '')).toContain(await sha256(bytes));
	});
	it.each([0, 90, 180, 270])('registers display coordinates to a shifted crop with rotation %i', async (rotation) => {
		const doc = await base(rotation);
		const original = await doc.save();
		const [info] = (await validateUploadedBasePdf(original)).pages;
		expect(info).toEqual({ rotation, width: rotation % 180 ? 500 : 300, height: rotation % 180 ? 300 : 500 });
		const [a, b, c, d, e, f] = displayTransform({ ...info, x: 10, y: 20, w: 300, h: 500 });
		const topLeft = [c * info.height + e, d * info.height + f],
			bottomRight = [a * info.width + e, b * info.width + f];
		const corners: Record<number, number[][]> = {
			0: [
				[10, 520],
				[310, 20],
			],
			90: [
				[10, 20],
				[310, 520],
			],
			180: [
				[310, 20],
				[10, 520],
			],
			270: [
				[310, 520],
				[10, 20],
			],
		};
		expect([topLeft, bottomRight]).toEqual(corners[rotation]);
		const result = await renderOverlayContractPdf(
			original,
			{
				...input,
				fields: [
					{
						id: 'place',
						roleKey: 'a',
						type: 'place',
						label: 'Ort',
						required: true,
						overlay: { pageIndex: 0, xPct: 3, yPct: 10, widthPct: 32, heightPct: 11 },
					},
				],
				values: { place: 'Genève' },
			},
			await nodeContractAssets(),
		);
		expect((await text(result))[0]).toContain('Genève');
	});
	it('omits document actions in base previews and sealed overlays', async () => {
		const doc = await base();
		doc.addJavaScript('inert', '');
		doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj([doc.getPage(0).ref, 'Fit']));
		const original = await doc.save();
		for (const bytes of [
			(await sanitizeBasePdf(original)).bytes,
			await renderOverlayContractPdf(original, input, await nodeContractAssets()),
		]) {
			const pdf = await PDFDocument.load(bytes);
			expect(pdf.catalog.has(PDFName.of('OpenAction'))).toBe(false);
			expect(pdf.catalog.has(PDFName.of('Names'))).toBe(false);
		}
	});
	it('seals a form whose fields have no appearance of their own', async () => {
		const doc = await base();
		const form = doc.getForm();
		const name = form.createTextField('name');
		name.setText('Martha Keller');
		name.addToPage(doc.getPage(0), { x: 40, y: 400, width: 200, height: 20 });
		form.createTextField('empty').addToPage(doc.getPage(0), { x: 40, y: 360, width: 200, height: 20 });
		// Exported forms often leave drawing to the viewer: no /AP on the widgets.
		for (const field of form.getFields())
			for (const widget of field.acroField.getWidgets()) widget.dict.delete(PDFName.of('AP'));
		const sealed = await PDFDocument.load(
			await renderOverlayContractPdf(
				await doc.save({ updateFieldAppearances: false }),
				input,
				await nodeContractAssets(),
			),
		);
		expect(sealed.catalog.has(PDFName.of('AcroForm'))).toBe(false);
		expect((await text(await sealed.save()))[0]).toContain('Martha Keller');
	});
	it('rejects corrupt, encrypted, oversized and overlong base documents', async () => {
		const long = await PDFDocument.create();
		for (let i = 0; i < 51; i++) long.addPage();
		const protectedDoc = await base();
		protectedDoc.context.trailerInfo.Encrypt = protectedDoc.context.register(
			protectedDoc.context.obj({ Filter: 'Standard' }),
		);
		for (const bytes of [
			new Uint8Array(1),
			new TextEncoder().encode('%PDF-broken'),
			new Uint8Array(15 * 1024 * 1024 + 1),
			await long.save(),
			await protectedDoc.save(),
		]) {
			await expect(validateUploadedBasePdf(bytes)).rejects.toThrow('error.ws.contract_base_pdf_invalid');
		}
	});
});
