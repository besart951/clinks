import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { newId, type EmploymentId, type PartyAddressId, type PartyId, type TenantId } from '../src/shared/ids.ts';
import {
	enforceSinglePrimaryAddress,
	isAddressContext,
	primaryAddress,
	toAddress,
	type PartyAddress,
} from '../src/contacts/party-addresses.ts';

const tenantId = newId<TenantId>();
const partyId = newId<PartyId>();
const ts = '2026-11-30T10:00:00.000Z';

function addr(partial: Partial<PartyAddress>): PartyAddress {
	return {
		id: newId<PartyAddressId>(),
		tenantId,
		partyId,
		revision: 1,
		createdAt: ts,
		updatedAt: ts,
		context: 'private',
		employmentId: null,
		street: 'Bahnhofstrasse',
		houseNumber: '10',
		zip: '3000',
		city: 'Bern',
		country: 'CH',
		extra: '',
		isPrimary: false,
		...partial,
	};
}

describe('party addresses', () => {
	it('enforces single primary per (tenant, party, context, employment)', () => {
		const empId = newId<EmploymentId>();
		const privOld = addr({ context: 'private', street: 'Altweg', isPrimary: true });
		const biz = addr({ context: 'business', employmentId: empId, street: 'Praxisweg', isPrimary: true });
		const privNew = addr({ context: 'private', street: 'Neuweg', isPrimary: true });

		const updated = enforceSinglePrimaryAddress([privOld, biz], privNew);
		assert.equal(updated.find((item) => item.id === privOld.id)?.isPrimary, false);
		assert.equal(updated.find((item) => item.id === privNew.id)?.isPrimary, true);
		assert.equal(updated.find((item) => item.id === biz.id)?.isPrimary, true);
		assert.equal(isAddressContext('care'), true);
		assert.equal(isAddressContext('unknown'), false);
	});

	it('picks primary address by context chain and projects to structured QR Address', () => {
		const priv = addr({
			context: 'private',
			street: 'Seestrasse',
			houseNumber: '4',
			zip: '2502',
			city: 'Biel',
			isPrimary: true,
		});
		const care = addr({
			context: 'care',
			street: 'Altersheimweg',
			houseNumber: '12',
			zip: '2502',
			city: 'Biel',
			isPrimary: true,
		});
		const billing = addr({
			context: 'billing',
			street: 'Treuhandgasse',
			houseNumber: '1',
			zip: '3001',
			city: 'Bern',
			isPrimary: true,
		});

		const chosenCare = primaryAddress([priv, care, billing], ['care', 'private']);
		const chosenBilling = primaryAddress([priv, care, billing], ['billing', 'business', 'private']);
		assert.ok(chosenCare);
		assert.ok(chosenBilling);
		assert.deepEqual(toAddress(chosenCare), {
			country: 'CH',
			street: 'Altersheimweg',
			houseNumber: '12',
			zip: '2502',
			city: 'Biel',
		});
		assert.deepEqual(toAddress(chosenBilling), {
			country: 'CH',
			street: 'Treuhandgasse',
			houseNumber: '1',
			zip: '3001',
			city: 'Bern',
		});
	});
});
