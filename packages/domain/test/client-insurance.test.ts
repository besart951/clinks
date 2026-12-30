import { expect, it } from 'vitest';
import { billingLink, clientInsurance, linkedPayers } from '../src/spitex/client-insurance.ts';
import type { PartyId, TenantId } from '../src/shared/ids.ts';

it('checks the insurance number in either mode, but only requests an addressee for direct billing', () => {
	const check = (
		billingMode: 'tiers_garant' | 'tiers_payant' | null,
		insuranceNumber: string,
		known: boolean | null = false,
	) =>
		clientInsurance({ billingMode, insuranceNumber }, known)
			.filter((item) => !item.complete)
			.map((item) => item.key);
	expect(check('tiers_garant', 'A')).toEqual([]);
	expect(check('tiers_garant', '  ')).toEqual(['insuranceNumber']);
	expect(check('tiers_payant', '  ')).toEqual(['insuranceNumber', 'payer']);
	expect(check('tiers_payant', 'A', true)).toEqual([]);
	expect(check('tiers_payant', 'A', null)).toEqual([]);
	expect(check(null, '  ')).toEqual(['insuranceNumber', 'billingMode']);
	expect(clientInsurance(undefined, false).map((item) => item.complete)).toEqual([false, false]);
});

it('counts only outgoing billing relationships with an active target in the right scope', () => {
	const tenantId = 'team' as TenantId;
	const partyId = 'client' as PartyId;
	const linkedPartyId = 'insurer' as PartyId;
	const link = { tenantId, partyId, linkedPartyId, role: 'client', kind: 'insurer' } as const;
	expect(billingLink(link, tenantId)).toBe(true);
	expect(billingLink({ ...link, role: null }, tenantId)).toBe(true);
	expect(billingLink({ ...link, kind: 'payer' }, tenantId)).toBe(false);
	expect(billingLink({ ...link, kind: 'payer', role: null }, tenantId)).toBe(false);
	expect(billingLink(link, 'other' as TenantId)).toBe(false);
	expect(billingLink({ ...link, role: 'patient' }, tenantId)).toBe(false);
	expect(billingLink({ ...link, kind: 'relative' }, tenantId)).toBe(false);
	expect(billingLink({ ...link, partyId: linkedPartyId }, tenantId)).toBe(false);
	expect(linkedPayers([link], new Set()).size).toBe(0);
	expect(linkedPayers([link, link], new Set([linkedPartyId]))).toEqual(new Set([partyId]));
	expect(
		linkedPayers([{ ...link, partyId: linkedPartyId, linkedPartyId: partyId }], new Set([partyId])).has(partyId),
	).toBe(false);
});
