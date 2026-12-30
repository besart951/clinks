import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { newId, type ContactPointId, type EmploymentId, type PartyId, type TenantId } from '../src/shared/ids.ts';
import {
	enforceSinglePrimaryContactPoint,
	isContactPointChannel,
	isContactPointContext,
	normalizeContactPointValue,
	primaryContactPoint,
	type PartyContactPoint,
} from '../src/contacts/party-contact-points.ts';

const tenantId = newId<TenantId>();
const partyId = newId<PartyId>();
const ts = '2026-11-30T10:00:00.000Z';

function point(partial: Partial<PartyContactPoint>): PartyContactPoint {
	return {
		id: newId<ContactPointId>(),
		tenantId,
		partyId,
		revision: 1,
		createdAt: ts,
		updatedAt: ts,
		channel: 'email',
		context: 'private',
		employmentId: null,
		value: 'anna@example.ch',
		label: '',
		isPrimary: false,
		...partial,
	};
}

describe('party contact points', () => {
	it('normalizes email addresses and validates channel/context enums', () => {
		assert.equal(normalizeContactPointValue('email', ' Anna.Meier@EXAMPLE.CH '), 'anna.meier@example.ch');
		assert.equal(normalizeContactPointValue('phone', ' +41 31 123 45 67 '), '+41 31 123 45 67');
		assert.equal(isContactPointChannel('mobile'), true);
		assert.equal(isContactPointChannel('pager'), false);
		assert.equal(isContactPointContext('business'), true);
		assert.equal(isContactPointContext('other'), false);
	});

	it('enforces a single primary per (tenant, party, channel, context, employment)', () => {
		const empA = newId<EmploymentId>();
		const privPrimary = point({ channel: 'phone', context: 'private', value: '+41 79 111 11 11', isPrimary: true });
		const empPrimary = point({
			channel: 'phone',
			context: 'business',
			employmentId: empA,
			value: '+41 31 999 00 00',
			isPrimary: true,
		});
		const nextPrivPrimary = point({
			channel: 'phone',
			context: 'private',
			value: '+41 79 222 22 22',
			isPrimary: true,
		});

		const updated = enforceSinglePrimaryContactPoint([privPrimary, empPrimary], nextPrivPrimary);
		assert.equal(updated.find((item) => item.id === privPrimary.id)?.isPrimary, false);
		assert.equal(updated.find((item) => item.id === nextPrivPrimary.id)?.isPrimary, true);
		// Different context/employment primary remains untouched.
		assert.equal(updated.find((item) => item.id === empPrimary.id)?.isPrimary, true);
	});

	it('resolves the best contact point across preferred context fallbacks and employment scope', () => {
		const empId = newId<EmploymentId>();
		const points = [
			point({ channel: 'email', context: 'private', value: 'privat@example.ch', isPrimary: true }),
			point({
				channel: 'email',
				context: 'business',
				employmentId: empId,
				value: 'praxis@example.ch',
				isPrimary: true,
			}),
			point({ channel: 'email', context: 'billing', value: 'rechnung@example.ch', isPrimary: false }),
		];
		assert.equal(primaryContactPoint(points, 'email', ['business', 'private'])?.value, 'praxis@example.ch');
		assert.equal(primaryContactPoint(points, 'email', ['care', 'private'])?.value, 'privat@example.ch');
		assert.equal(primaryContactPoint(points, 'email', ['billing', 'business'])?.value, 'rechnung@example.ch');
		assert.equal(primaryContactPoint(points, 'phone', ['private']), null);
	});
});
