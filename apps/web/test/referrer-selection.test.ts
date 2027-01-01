import { describe, expect, it } from 'vitest';
import type { PartyId } from '@clinks/domain/ids';
import type { ContactTables } from '../src/lib/data/contact-write';
import {
	emptyReferrer,
	normalizeReferrer,
	referrerErrors,
	referrerWrites,
} from '../src/lib/data/parties/referrer-selection';

function tables() {
	const names = ['parties', 'people', 'organisations', 'roles', 'points', 'addresses', 'referrers', 'links'];
	return Object.fromEntries(
		names.map((name) => [
			name,
			{
				prepareCreate: (draft: unknown, id: string) => ({ name, draft, id }),
			},
		]),
	) as unknown as ContactTables<{ name: string; draft: Record<string, unknown>; id: string }>;
}

describe('patient referrer', () => {
	const patient = 'patient' as PartyId;
	it('normalizes printed identifiers and validates optional fields', () => {
		const draft = { ...emptyReferrer(), lastName: 'Muster', glnNumber: '7601 002117111', zsrNumber: 'n 7372.01' };
		expect(normalizeReferrer(draft)).toMatchObject({ glnNumber: '7601002117111', zsrNumber: 'N737201' });
		expect(referrerErrors(draft)).toEqual({});
		expect(referrerErrors({ ...draft, glnNumber: '123', zsrNumber: 'bad' })).toMatchObject({
			glnNumber: 'error.ws.facet.gln_number',
			zsrNumber: 'error.ws.facet.zsr_number',
		});
		expect(referrerErrors(emptyReferrer())).toHaveProperty('lastName');
		expect(referrerErrors({ ...emptyReferrer(), kind: 'organization' })).toHaveProperty('organizationName');
	});
	it('links an existing referrer without creating another contact', () => {
		const writes = referrerWrites(tables(), patient, { mode: 'existing', id: 'ref' as PartyId });
		expect(writes).toHaveLength(1);
		expect(writes[0]).toMatchObject({
			name: 'links',
			draft: { partyId: patient, linkedPartyId: 'ref', kind: 'referrer', role: 'patient' },
		});
		expect(referrerWrites(tables(), patient, { mode: 'none' })).toEqual([]);
	});
	it('creates an organisation, its role and facet before linking it', () => {
		const writes = referrerWrites(tables(), patient, {
			mode: 'new',
			draft: { ...emptyReferrer(), kind: 'organization', organizationName: 'Klinik Beispiel', zsrNumber: 'N 7372.01' },
		});
		expect(writes.map((write) => write.name)).toEqual(['parties', 'organisations', 'roles', 'referrers', 'links']);
		expect(writes[2].draft).toMatchObject({ role: 'referrer', partyId: writes[0].id });
		expect(writes[3].draft).toMatchObject({ zsrNumber: 'N737201', partyId: writes[0].id });
		expect(writes[4].draft).toMatchObject({ linkedPartyId: writes[0].id, partyId: patient });
	});
});
