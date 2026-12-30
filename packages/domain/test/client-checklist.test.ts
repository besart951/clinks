import { expect, it } from 'vitest';
import { fileChecks } from '../src/spitex/client-checklist.ts';
import type { CareOrderId, PartyId } from '../src/shared/ids.ts';

const master = {
	name: 'Meier',
	birthday: '1966-03-17',
	email: null,
	phone: '  ',
	mobile: '+41 32 000 00 00',
	address: { street: 'Matte', houseNumber: '', zip: '2502', city: 'Biel', country: 'CH' },
};
const facet = { insuranceNumber: 'TK-1', billingMode: 'tiers_garant' as const };
const partyId = 'a' as PartyId;
const other = 'b' as PartyId;
const visit = {
	kind: 'spitex',
	partyId,
	status: 'planned',
	start: '2026-11-23T23:15:00Z',
	service: 'treatment_care',
} as const;
const order = { items: [], id: 'o' as CareOrderId, partyId, validFrom: '2026-11-24', validUntil: '2026-11-24' };
const care = { partyId, today: '2026-11-23', zone: 'Europe/Zurich', visits: [visit], orders: [order] };

it('only checks fields that apply and keeps one reachable channel sufficient', () => {
	expect(fileChecks({})).toEqual({ done: 0, total: 0, missing: [] });
	expect(fileChecks({ master, insurance: { facet, insurerKnown: false }, care })).toEqual({
		done: 7,
		total: 7,
		missing: [],
	});
	expect(fileChecks({ master: { ...master, birthday: undefined, mobile: null, email: 'test@example.ch' } })).toEqual({
		done: 3,
		total: 3,
		missing: [],
	});
	const missing = fileChecks({
		master: { ...master, mobile: ' ', birthday: null, name: '', address: { ...master.address, city: ' ' } },
	});
	expect(missing.missing.map((v) => v.key)).toEqual(['name', 'birthday', 'contact', 'address']);
});
it('removes a corrected field immediately, omitting an insurer check without relationship access', () => {
	const invoice = { insuranceNumber: ' ', billingMode: 'tiers_payant' as const };
	const data = { facet: invoice, insurerKnown: false };
	expect(fileChecks({ master, insurance: data }).missing.map((v) => v.key)).toEqual(['insuranceNumber', 'payer']);
	expect(fileChecks({ insurance: { ...data, insurerKnown: null } }).total).toBe(2);
	expect(
		fileChecks({ insurance: { ...data, facet: { ...invoice, insuranceNumber: 'OK' } } }).missing.map((v) => v.key),
	).toEqual(['payer']);
});
it('checks actual KLV care dates including local midnight, not old visits, unrelated people or household work', () => {
	const visits = [
		{ ...visit, status: 'cancelled' as const },
		{ ...visit, start: '2026-11-21T20:00:00Z' },
		{ ...visit, service: 'support' as const },
		{ ...visit, service: 'housekeeping' as const },
		{ ...visit, kind: 'physio' as const },
		{ ...visit, partyId: other },
		{ ...visit, service: null },
	];
	expect(fileChecks({ care: { ...care, visits, orders: [] } }).total).toBe(0);
	expect(fileChecks({ care: { ...care, orders: [{ ...order, partyId: other }] } }).missing[0].day).toBe('2026-11-24');
	expect(
		fileChecks({
			care: {
				...care,
				visits: [{ ...visit, start: '2026-12-01T10:00:00Z' }, visit, { ...visit, start: '2026-11-25T10:00:00Z' }],
			},
		}).missing[0].day,
	).toBe('2026-11-25');
});
