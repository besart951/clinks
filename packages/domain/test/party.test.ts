import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { newId, type PartyId, type TenantId } from '../src/shared/ids.ts';
import {
	appointmentHeading,
	computePartyDisplayName,
	isPartyKind,
	partyVisitLabel,
	type PartyIdentity,
} from '../src/contacts/party.ts';
import {
	activeEmployments,
	enforceSinglePrimaryEmployment,
	isEmploymentActive,
	type PartyEmployment,
} from '../src/contacts/party-employments.ts';
import { canSeeFacet, canSetFacet, facetKeys, isBillingMode } from '../src/contacts/party-facets.ts';
import {
	insurerPartyOf,
	isPartyCareKind,
	isPartyLinkKind,
	partyLinkRoleFor,
	partyLinksOf,
	type PartyLink,
} from '../src/contacts/party-links.ts';
import {
	canSeePartyRole,
	canSetPartyRole,
	isPartyRole,
	partyRoleAccess,
	partyRoles,
	visiblePartyRoles,
	type RoleCheck,
} from '../src/contacts/party-roles.ts';
import type { ModuleKey, Permission } from '../src/access/modules.ts';

function check(permissions: Permission[], modules: ModuleKey[]): RoleCheck {
	return { grants: (permission) => permissions.includes(permission), booked: (module) => modules.includes(module) };
}

const tenantId = newId<TenantId>();
const ts = '2026-11-30T10:00:00.000Z';

describe('party identity, roles, facets, employments and links', () => {
	it('computes display names for person and organization identities', () => {
		const personId = newId<PartyId>();
		const personIdentity: PartyIdentity = {
			kind: 'person',
			person: {
				id: personId,
				partyId: personId,
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				firstName: 'Anna',
				lastName: 'Meier',
				salutation: 'Frau',
				title: 'Dr.',
				birthday: '1980-05-12',
				gender: 'female',
			},
		};
		assert.equal(computePartyDisplayName(personIdentity), 'Anna Meier');

		const orgId = newId<PartyId>();
		const orgIdentity: PartyIdentity = {
			kind: 'organization',
			organization: {
				id: orgId,
				partyId: orgId,
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				name: '  Hausarztpraxis Seeland AG ',
				legalForm: 'AG',
				uidNumber: 'CHE-123.456.789',
				vatNumber: 'CHE-123.456.789 MWST',
				industry: 'healthcare',
			},
		};
		assert.equal(computePartyDisplayName(orgIdentity), 'Hausarztpraxis Seeland AG');
		assert.equal(isPartyKind('person'), true);
		assert.equal(isPartyKind('organization'), true);
		assert.equal(isPartyKind('company'), false);
		assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Grundpflege' }, 'Anna Meier'), 'Anna Meier · Grundpflege');
		assert.equal(partyVisitLabel({ kind: 'spitex', title: 'Anna Meier' }, 'Anna Meier'), 'Anna Meier');
		assert.equal(
			partyVisitLabel({ kind: 'physio', title: 'Physiotherapie' }, 'Anna Meier'),
			'Anna Meier · Physiotherapie',
		);
		assert.equal(partyVisitLabel({ kind: 'meeting', title: 'Teamsitzung' }, null), 'Teamsitzung');
	});

	it('lists treatments and visits by the person and meetings by their title', () => {
		assert.deepEqual(appointmentHeading({ kind: 'spitex', title: 'Morgentoilette' }, 'Anna Meier', 'Grundpflege'), {
			name: 'Anna Meier',
			detail: 'Grundpflege · Morgentoilette',
		});
		assert.deepEqual(appointmentHeading({ kind: 'physio', title: 'Anna Meier' }, ' Anna Meier ', 'Erstbehandlung'), {
			name: 'Anna Meier',
			detail: 'Erstbehandlung',
		});
		assert.deepEqual(appointmentHeading({ kind: 'spitex', title: 'Grundpflege' }, 'Anna Meier', 'Grundpflege'), {
			name: 'Anna Meier',
			detail: 'Grundpflege',
		});
		assert.deepEqual(appointmentHeading({ kind: 'spitex', title: 'Einkaufen' }, null, 'Hauswirtschaft'), {
			name: 'Einkaufen',
			detail: 'Hauswirtschaft',
		});
		assert.deepEqual(appointmentHeading({ kind: 'meeting', title: 'Standortgespräch' }, 'Anna Meier'), {
			name: 'Standortgespräch',
			detail: 'Anna Meier',
		});
	});

	it('gates every role including employee and checks all five facets by module and rights', () => {
		for (const role of partyRoles) {
			const access = partyRoleAccess[role];
			assert.ok(access.see.length > 0, role);
			assert.ok(access.set.length > 0, role);
		}
		const office = check(['contacts.read', 'contacts.write', 'spitex.read', 'spitex.write'], ['spitex', 'physio']);
		assert.equal(canSeePartyRole('client', office), true);
		assert.equal(canSeePartyRole('employee', office), true);
		assert.equal(canSetPartyRole('employee', office), false); // requires team.manage
		assert.equal(canSeePartyRole('patient', office), false);
		assert.deepEqual(visiblePartyRoles(office), ['client', 'employee', 'referrer']);

		const hrManager = check(['contacts.read', 'team.manage', 'physio.read', 'physio.write'], ['physio']);
		assert.equal(canSetFacet('employee', hrManager), true);
		assert.equal(canSeeFacet('client', hrManager), false);
		assert.equal(canSetFacet('patient', hrManager), true);
		assert.equal(facetKeys.length, 5);
		assert.equal(isPartyRole('employee'), true);
		assert.equal(isPartyRole('unknown'), false);
		assert.equal(isBillingMode('tiers_payant'), true);
		assert.equal(isBillingMode('cash'), false);
	});

	it('tracks active employments and enforces one primary employment per person', () => {
		const personPartyId = newId<PartyId>();
		const orgA = newId<PartyId>();
		const orgB = newId<PartyId>();
		const emp1: PartyEmployment = {
			id: newId(),
			tenantId,
			revision: 1,
			createdAt: ts,
			updatedAt: ts,
			personPartyId,
			organizationPartyId: orgA,
			roleTitle: 'Hausärztin',
			department: 'Innere Medizin',
			startDate: '2020-01-01',
			endDate: null,
			isPrimary: true,
		};
		const emp2: PartyEmployment = {
			id: newId(),
			tenantId,
			revision: 1,
			createdAt: ts,
			updatedAt: ts,
			personPartyId,
			organizationPartyId: orgB,
			roleTitle: 'Konsiliarärztin',
			department: 'Reha',
			startDate: '2025-01-01',
			endDate: '2025-12-31',
			isPrimary: true,
		};
		assert.equal(isEmploymentActive(emp1, '2026-06-01'), true);
		assert.equal(isEmploymentActive(emp2, '2026-06-01'), false);
		assert.equal(activeEmployments([emp1, emp2], '2026-06-01').length, 1);

		const merged = enforceSinglePrimaryEmployment([emp1], emp2);
		assert.equal(merged.find((item) => item.id === emp1.id)?.isPrimary, false);
		assert.equal(merged.find((item) => item.id === emp2.id)?.isPrimary, true);
	});

	it('orders bidirectional party links and resolves care and insurer links', () => {
		const clientId = newId<PartyId>();
		const gpId = newId<PartyId>();
		const insurerId = newId<PartyId>();
		const links: PartyLink[] = [
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: clientId,
				linkedPartyId: insurerId,
				kind: 'insurer',
				role: 'client',
				note: '',
			},
			{
				id: newId(),
				tenantId,
				revision: 1,
				createdAt: ts,
				updatedAt: ts,
				partyId: clientId,
				linkedPartyId: gpId,
				kind: 'gp',
				role: 'client',
				note: 'Seit 2021',
			},
		];
		const views = partyLinksOf(clientId, links);
		assert.equal(views[0].link.kind, 'gp');
		assert.equal(views[1].link.kind, 'insurer');
		assert.equal(insurerPartyOf(clientId, links), insurerId);
		assert.equal(isPartyCareKind('emergency'), true);
		assert.equal(isPartyCareKind('insurer'), false);
		assert.equal(isPartyLinkKind('guardian'), true);
		assert.equal(
			partyLinkRoleFor(['employee', 'client'], (role) => role === 'client'),
			'client',
		);
	});
});
