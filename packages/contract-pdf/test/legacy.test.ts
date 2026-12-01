import { PDFArray, PDFDocument, PDFName, PDFPage, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nodeAssets } from '@clinks/invoice-pdf/node-assets';
import { ContractPdfTextError, renderPhysioContract, type PhysioContractPdfInput } from '../src/legacy.ts';

const input: PhysioContractPdfInput = {
	id: '019a0000-0000-7000-8000-000000000001',
	practice: 'Praxis Bär AG',
	patient: 'Léa Müller',
	title: 'Behandlungsvereinbarung',
	body: 'Körperliche Behandlung und regelmässige Übungen.',
	t: (key, params) =>
		({
			'ui.ws.physio.patient': 'Patient:in',
			'ui.ws.calendar.location': 'Ort',
			'ui.ws.physio_contract.signature': 'Unterschrift',
			'ui.ws.pdf.page': `Seite ${params?.page} von ${params?.count}`,
		})[key],
};
const signature = {
	signerName: 'Léa Müller',
	place: 'Zürich',
	signedAt: '2026-03-29T01:15:30Z',
	strokes: [
		[
			{ x: 0, y: 0 },
			{ x: 1, y: 1 },
		],
	],
};
const render = async (changes: Partial<PhysioContractPdfInput>) =>
	PDFDocument.load(await renderPhysioContract({ ...input, ...changes }, await nodeAssets()), { updateMetadata: false });

afterEach(() => vi.restoreAllMocks());

describe('patient contract PDF', () => {
	it.each([undefined, signature])(
		'renders identical bytes when the same document is rendered later',
		async (acceptance) => {
			const assets = await nodeAssets();
			const document = { ...input, signature: acceptance };
			vi.useFakeTimers({ toFake: ['Date'] });
			try {
				vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
				const first = await renderPhysioContract(document, assets);
				vi.setSystemTime(new Date('2026-08-01T12:00:00Z'));
				const again = await renderPhysioContract(document, assets);
				expect(Buffer.from(first).equals(Buffer.from(again))).toBe(true);
			} finally {
				vi.useRealTimers();
			}
		},
	);

	it('embeds the names, identifier and document title and converts the server instant at the Swiss DST boundary', async () => {
		const draw = vi.spyOn(PDFPage.prototype, 'drawText');
		const doc = await render({ signature });
		const text = draw.mock.calls.map(([value]) => value);
		expect(text).toContain('Praxis Bär AG');
		expect(text).toContain('Patient:in: Léa Müller');
		expect(text).toContain(signature.signerName);
		expect(text).toContain('Ort: Zürich');
		expect(text).toContainEqual(expect.stringMatching(/29\.03\.2026.*03:15:30.*(?:GMT|UTC)\+2/));
		expect(text).toContain(input.id);
		expect(doc.getSubject()).toBe(input.id);
		expect(doc.getTitle()).toBe(input.title);
		expect(doc.getCreationDate()).toEqual(new Date(signature.signedAt));
		const stream = doc.getPage(0).node.lookup(PDFName.of('Contents'), PDFArray).lookup(0, PDFRawStream);
		const ops = new TextDecoder().decode(decodePDFRawStream(stream).decode());
		const segment = /1\.6 w\s+1 J\s+1 j\s+([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l/.exec(ops);
		expect(segment).not.toBeNull();
		expect((Number(segment![3]) - Number(segment![1])) / (Number(segment![2]) - Number(segment![4]))).toBeCloseTo(3);
	});

	it('keeps paragraph breaks and every character of a long token across pages, and adds no signature to a preview', async () => {
		const draw = vi.spyOn(PDFPage.prototype, 'drawText');
		const long = 'Ö'.repeat(9000);
		const doc = await render({ body: 'Absatz A\r\n\r\nAbsatz B\n' + long + '\nSchluss' });
		const drawn = draw.mock.calls.map(([value, options]) => ({ value, y: options!.y! }));
		const first = drawn.find((line) => line.value === 'Absatz A')!,
			second = drawn.find((line) => line.value === 'Absatz B')!;
		expect(first.y - second.y).toBeCloseTo(2 * 11 * 1.4);
		expect(
			drawn
				.filter((line) => /^Ö+$/.test(line.value))
				.map((line) => line.value)
				.join(''),
		).toBe(long);
		expect(drawn.some((line) => line.value === 'Schluss')).toBe(true);
		expect(drawn.some((line) => line.value === 'Unterschrift')).toBe(false);
		expect(doc.getPageCount()).toBeGreaterThan(2);
		expect(drawn.filter((line) => line.value === input.id)).toHaveLength(doc.getPageCount());
		expect(drawn.every((line) => line.y >= 20)).toBe(true);
	});

	it('rejects unsupported glyphs and invisible directional overrides rather than dropping contract content', async () => {
		await expect(render({ patient: 'Léa 🩺' })).rejects.toThrow(ContractPdfTextError);
		await expect(render({ body: 'A\u202eB' })).rejects.toThrow(ContractPdfTextError);
		await expect(render({ signature: { ...signature, signerName: '林' } })).rejects.toThrow(ContractPdfTextError);
	});

	it('rejects signature coordinates that cannot be placed within the displayed pad', async () => {
		await expect(render({ signature: { ...signature, strokes: [[{ x: 0, y: NaN }]] } })).rejects.toThrow(RangeError);
	});
});
