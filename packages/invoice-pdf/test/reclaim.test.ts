import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, it } from 'vitest';
import type { Writer } from '../src/layout.ts';
import { nodeAssets } from '../src/node-assets.ts';
import { drawReclaimLines, drawReclaimParties, type PdfReclaim, type ReclaimLabels } from '../src/reclaim.ts';
import { renderInvoicePdf } from '../src/render.ts';

const reclaim: PdfReclaim = {
	billingMode: 'Tiers garant',
	biller: { name: 'Stille Physio', gln: '7601000000002', zsr: 'C123456' },
	provider: { name: 'Lea Moser', gln: '7601000000019', zsr: 'D654321' },
	patient: {
		name: 'Anna Gerber',
		address: ['Mettlenweg 8', '3250 Lyss'],
		birthdate: '14.04.1958',
		ahv: '756.1234.5678.97',
		insuredId: '80756000123',
	},
	insurer: 'Krankenkasse Muster',
	law: 'KVG',
	reason: 'Krankheit',
	period: '10.11.2026 – 24.11.2026',
	canton: 'ZH',
	referrer: 'Dr. med. Urs Meier · GLN 7601000000026',
	diagnosis: 'Lumbovertebrales Syndrom',
};
const labels = Object.fromEntries(
	[
		'biller',
		'provider',
		'patient',
		'insurer',
		'billingMode',
		'law',
		'reason',
		'period',
		'canton',
		'referrer',
		'diagnosis',
		'birthdate',
		'ahv',
		'insuredId',
		'date',
		'tariff',
		'code',
		'description',
		'quantity',
		'points',
		'pointValue',
		'amount',
	].map((key) => [key, `[${key}]`]),
) as ReclaimLabels;
const lines = [
	{
		description: 'Sitzungspauschale allgemeine Physiotherapie',
		quantity: 1,
		unitPrice: 6385,
		vatRate: 0 as const,
		tariff: '312',
		code: '7301',
		points: 48,
		pointValue: 1330,
		date: '2026-11-10',
	},
	{
		description: 'Zuschlag erste Behandlung',
		quantity: 1,
		unitPrice: 3190,
		vatRate: 0 as const,
		tariff: '312',
		code: '7350',
		points: 24,
		pointValue: 1330,
		date: '2026-11-10',
	},
];
const format = {
	date: (value: string) => value.split('-').reverse().join('.'),
	money: (r: number) => (r / 100).toFixed(2),
	quantity: String,
};

/** A writer that records the text drawn, to see every field on the slip. */
async function recorder() {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const drawn: string[] = [];
	const page = { drawText: (value: string) => drawn.push(value), drawRectangle: () => {}, drawLine: () => {} };
	const writer = { fonts: { regular: font, bold: font }, page, y: 800, ensure() {}, newPage() {}, gap() {}, text() {} };
	return { writer: writer as unknown as Writer, drawn };
}

describe('Rückforderungsbeleg', () => {
	it('prints every party and case field and each tariff line', async () => {
		const { writer, drawn } = await recorder();
		drawReclaimParties(writer, reclaim, labels);
		drawReclaimLines(writer, lines, labels, format);
		const text = drawn.join(' ');
		for (const value of [
			'GLN 7601000000002',
			'ZSR C123456',
			'GLN 7601000000019',
			'ZSR D654321',
			'Anna Gerber',
			'3250 Lyss',
			'756.1234.5678.97',
			'80756000123',
			'Krankenkasse Muster',
			'KVG',
			'Krankheit',
			'Tiers garant',
			'Lumbovertebrales Syndrom',
			'GLN 7601000000026',
		])
			assert.ok(text.includes(value), value);
		for (const value of ['10.11.2026', '312', '7301', '7350', '48', '24', '1.33', '63.85', '31.90'])
			assert.ok(drawn.includes(value), value);
		for (const label of Object.values(labels)) assert.ok(drawn.includes(label), label);
	});

	it('renders as a PDF with the QR payment part on the same page', async () => {
		const bytes = await renderInvoicePdf(
			{
				tenant: {
					name: 'Stille Physio',
					address: { street: 'Zentralplatz', houseNumber: '1', zip: '2502', city: 'Biel/Bienne' },
					vatNumber: '',
					iban: 'CH93 0076 2011 6238 5295 7',
					qrIban: '',
					brandColor: '#0f766e',
					logoDataUrl: null,
					invoiceSettings: { footer: '' },
				},
				recipient: {
					name: 'Anna Gerber',
					address: { street: 'Mettlenweg', houseNumber: '8', zip: '3250', city: 'Lyss' },
				},
				invoice: {
					number: '2026-0042',
					kind: 'invoice',
					issueDate: '2026-11-30',
					dueDate: '2026-12-30',
					lines,
					payments: [],
					notes: '',
					serviceFrom: '2026-11-10',
					serviceTo: '2026-11-24',
					createdAt: '2026-11-30T10:00:00Z',
				},
				reclaim: { data: reclaim, labels, title: 'Rückforderungsbeleg' },
				locale: 'de-CH',
				t: (key) => key,
				now: new Date('2026-11-30T10:00:00Z'),
			},
			await nodeAssets(),
		);
		await writeFile('/tmp/reclaim-sample.pdf', bytes);
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		assert.equal(doc.getPageCount(), 1);
		assert.equal(doc.getTitle(), 'Rückforderungsbeleg 2026-0042');
	});
});
