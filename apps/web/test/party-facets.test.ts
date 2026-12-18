import { describe, it, expect } from 'vitest';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { careAccess } from '../src/lib/features/contacts/care-access.ts';
import { contactFacetSections } from '../src/lib/features/contacts/party-facets.ts';

const read: RoleCheck = { booked: () => true, grants: (p) => ['finance.read', 'contacts.read'].includes(p) };
const t = (key: string) => key;
describe('contact role sections', () => {
	it('keeps the access to two care dossiers separate', () => {
		const roles = ['client', 'patient'] as const;
		const mixed: RoleCheck = {
			booked: () => true,
			grants: (p) => ['spitex.read', 'physio.read', 'physio.write'].includes(p),
		};
		expect(careAccess(roles, 'client', mixed)).toBe('readonly');
		expect(careAccess(roles, 'patient', mixed)).toBe('edit');
		expect(careAccess(roles, 'patient', read)).toBe('hidden');
		expect(careAccess(['patient'], 'client', mixed)).toBe('hidden');
		expect(careAccess(roles, 'client', { ...mixed, booked: () => false })).toBe('hidden');
	});
	it('gates each section by role, module, read and write rights', () => {
		const sections = contactFacetSections(['employee', 'supplier', 'referrer'], {}, read, [], t);
		expect(sections.map((s) => [s.facet, s.mode])).toEqual([
			['employee', 'readonly'],
			['finance', 'readonly'],
			['referrer', 'readonly'],
		]);
		expect(sections[0].fields.map((f) => f.key)).not.toContain('userId');
		expect(contactFacetSections(['payer'], {}, { ...read, booked: () => false }, [], t)).toEqual([]);
		expect(contactFacetSections(['payer'], {}, { ...read, grants: () => false }, [], t)).toEqual([]);
		expect(contactFacetSections([], {}, read, [], t)).toEqual([]);
	});
	it('uses optional validated fields and exhaustive billing choices', () => {
		const [section] = contactFacetSections(['payer'], {}, { ...read, grants: () => true }, [], t);
		expect(section.mode).toBe('edit');
		expect(section.fields.every((x) => x.removable && x.value === '')).toBe(true);
		expect(section.fields.find((x) => x.key === 'iban')?.validate?.('CH00')).toBe('error.ws.facet.iban');
		expect(section.fields.find((x) => x.key === 'billingMode')?.options?.map((o) => o.value)).toEqual([
			'',
			'tiers_garant',
			'tiers_payant',
		]);
	});
});
