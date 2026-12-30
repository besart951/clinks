import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { newId, type PartyId, type TenantId, type UserId } from '../src/shared/ids.ts';
import {
	bestPhone,
	contactableSources,
	toContactable,
	type PartyAggregate,
} from '../src/contacts/party-contactable.ts';

const tenantId = newId<TenantId>();
const partyId = newId<PartyId>();
const orgId = newId<PartyId>();
const empId = newId<PartyAggregate['employments'][number]['id']>();
const ts = '2026-11-30T10:00:00.000Z';

describe('Contactable port & dual-role PartyAggregate', () => {
	it('projects a dual-role person (employee + patient) across general, billing and care purposes without duplicate identity', () => {
		const aggregate: PartyAggregate = {
			party: {
				id: partyId,
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				kind: 'person',
				displayName: 'Anna Meier',
				language: 'de',
				notes: 'Mitarbeitende und Patientin zugleich',
				labels: [],
				newsletter: 'subscribed',
				newsletterConsentAt: ts,
				reminders: true,
				archived: false,
			},
			identity: {
				kind: 'person',
				person: {
					id: partyId,
					partyId,
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					firstName: 'Anna',
					lastName: 'Meier',
					salutation: 'Frau',
					title: '',
					birthday: '1988-04-10',
					gender: 'female',
				},
			},
			roles: [
				{ id: newId(), tenantId, revision: 1, createdAt: ts, updatedAt: ts, partyId, role: 'employee', status: null },
				{ id: newId(), tenantId, revision: 1, createdAt: ts, updatedAt: ts, partyId, role: 'patient', status: null },
			],
			employments: [
				{
					id: empId,
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					personPartyId: partyId,
					organizationPartyId: orgId,
					roleTitle: 'Physiotherapeutin',
					department: 'Praxis Nord',
					startDate: '2023-01-01',
					endDate: null,
					isPrimary: true,
				},
			],
			contactPoints: [
				{
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					channel: 'email',
					context: 'business',
					employmentId: empId,
					value: 'a.meier@praxis.ch',
					label: 'Praxis',
					isPrimary: true,
				},
				{
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					channel: 'email',
					context: 'private',
					employmentId: null,
					value: 'anna@privat.ch',
					label: '',
					isPrimary: true,
				},
				{
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					channel: 'mobile',
					context: 'care',
					employmentId: null,
					value: '+41 79 444 55 66',
					label: '',
					isPrimary: true,
				},
			],
			addresses: [
				{
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					context: 'private',
					employmentId: null,
					street: 'Privatweg',
					houseNumber: '3',
					zip: '3007',
					city: 'Bern',
					country: 'CH',
					extra: '',
					isPrimary: true,
				},
				{
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					context: 'billing',
					employmentId: null,
					street: 'Beistandstrasse',
					houseNumber: '8',
					zip: '3001',
					city: 'Bern',
					country: 'CH',
					extra: '',
					isPrimary: true,
				},
			],
			facets: {
				employee: {
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					userId: newId<UserId>(),
					employeeNumber: 'EMP-07',
					jobTitle: 'Physiotherapeutin',
					department: 'Praxis Nord',
					weeklyTargetMinutes: 2520,
					active: true,
				},
				patient: {
					id: newId(),
					tenantId,
					revision: 1,
					createdAt: ts,
					updatedAt: ts,
					partyId,
					ahvNumber: '756.1111.2222.33',
					insuranceNumber: '8075600001',
					billingMode: 'tiers_garant',
					referralNote: 'Knie links',
				},
			},
		};

		const general = toContactable(aggregate, 'general');
		assert.equal(general.displayName, 'Anna Meier');
		assert.equal(general.email, 'a.meier@praxis.ch');
		assert.equal(bestPhone(general), '+41 79 444 55 66');

		const billing = toContactable(aggregate, 'billing');
		assert.equal(billing.address?.street, 'Beistandstrasse');

		const care = toContactable(aggregate, 'care');
		assert.equal(care.email, 'anna@privat.ch');
		assert.equal(care.address?.street, 'Privatweg');

		// An edit of the shown e-mail changes the entry it was read from.
		const sources = contactableSources(aggregate, 'general');
		assert.equal(sources.email?.context, 'business');
		assert.equal(sources.email?.employmentId, empId);
		assert.equal(sources.phone, null);
		assert.equal(contactableSources(aggregate, 'care').address?.context, 'private');
	});
});
