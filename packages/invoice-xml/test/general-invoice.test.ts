import { describe, expect, it } from 'vitest';
import { generalInvoiceXml, type GeneralInvoiceInput } from '../src/general-invoice.ts';

const address = { street: 'Bahnhofstrasse', houseNumber: '12', zip: '8001', city: 'Zürich', country: 'CH' };
export const sample: GeneralInvoiceInput = {
	guid: '01a24b4dc08a759690ab4f2c3d1e0a77',
	requestId: 'R-2026-0042',
	timestamp: 1795392000,
	date: '2026-11-30',
	language: 'de',
	modus: 'production',
	billingMode: 'tiers_garant',
	biller: { gln: '7601000000002', zsr: 'C123456', company: 'Stille Physio & Training', address },
	provider: {
		gln: '7601000000019',
		zsr: 'D654321',
		person: { familyname: 'Moser', givenname: 'Lea', address },
	},
	patient: {
		gender: 'female',
		birthdate: '1958-04-14',
		ssn: '7561234567897',
		person: {
			familyname: 'Gerber',
			givenname: 'Anna',
			salutation: 'Frau',
			address: { ...address, street: 'Mettlenweg', houseNumber: '8', zip: '3250', city: 'Lyss' },
		},
	},
	insurer: { gln: '7601003000016', name: 'Krankenkasse Muster', address },
	referrer: { gln: '7601000000026', person: { familyname: 'Meier', givenname: 'Urs', address } },
	law: { type: 'KVG', insuredId: '80756000123', caseDate: '2026-11-02' },
	treatment: {
		dateBegin: '2026-11-10',
		dateEnd: '2026-11-24',
		canton: 'ZH',
		reason: 'disease',
		diagnosis: 'Lumbovertebrales Syndrom',
	},
	services: [
		{
			tariffType: '312',
			code: '7301',
			name: 'Sitzungspauschale allgemeine Physiotherapie',
			quantity: 1,
			date: '2026-11-10',
			providerGln: '7601000000019',
			unit: 48,
			unitFactor: 1.33,
			amount: 63.85,
			vatRate: 0,
		},
		{
			tariffType: '312',
			code: '7350',
			name: 'Zuschlag erste Behandlung',
			quantity: 1,
			date: '2026-11-10',
			providerGln: '7601000000019',
			unit: 24,
			unitFactor: 1.33,
			amount: 31.9,
			vatRate: 0,
		},
	],
	balance: { amount: 95.75, prepaid: 0, due: 95.75 },
	payment: {
		iban: 'CH4431999123000889012',
		reference: '210000000003139471430009017',
		creditor: 'Stille Physio & Training',
		address,
		days: 30,
	},
};

/** The elements of one tag name, in order, with their attributes. */
function elements(xml: string, name: string) {
	return [...xml.matchAll(new RegExp(`<invoice:${name}( [^>]*?)?/?>`, 'g'))].map((match) =>
		Object.fromEntries([...(match[1] ?? '').matchAll(/(\w+)="([^"]*)"/g)].map((attr) => [attr[1], attr[2]])),
	);
}

describe('generalInvoice 5.0 request', () => {
	const xml = generalInvoiceXml(sample);

	it('follows the schema order of the body', () => {
		const order = ['prolog', 'tiers_garant', 'esrQR', 'law', 'treatment', 'services'].map((name) =>
			xml.indexOf(`<invoice:${name}`),
		);
		expect(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1]))).toBe(true);
		expect(elements(xml, 'body')).toEqual([{ role: 'physiotherapist', place: 'practice' }]);
	});

	it('writes each service with tariff, points, point value and amount', () => {
		expect(elements(xml, 'service')).toEqual([
			expect.objectContaining({
				record_id: '1',
				tariff_type: '312',
				code: '7301',
				unit: '48',
				unit_factor: '1.33',
				amount: '63.85',
				provider_id: '7601000000019',
			}),
			expect.objectContaining({ record_id: '2', code: '7350', amount: '31.90', date_begin: '2026-11-10T00:00:00' }),
		]);
		expect(elements(xml, 'balance')[0]).toMatchObject({ amount: '95.75', amount_due: '95.75' });
	});

	it('names the patient as debitor under tiers garant and the insurer under tiers payant', () => {
		expect(elements(xml, 'debitor')[0].gln).toBe('2000000000000');
		const payant = generalInvoiceXml({ ...sample, billingMode: 'tiers_payant' });
		expect(payant).toContain('<invoice:tiers_payant allowModification="false">');
		expect(elements(payant, 'debitor')[0].gln).toBe('7601003000016');
		expect(elements(payant, 'transport')[0].to).toBe('7601003000016');
	});

	it('escapes text', () => {
		expect(xml).toContain('Stille Physio &amp; Training');
		expect(xml).not.toContain('& Training');
	});

	it('stays as it is', () => {
		expect(xml).toMatchSnapshot();
	});
});
