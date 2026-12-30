import { canPlanVisit } from '@clinks/domain/client-status';
import { type PartyId, type PartyLinkId } from '@clinks/domain/ids';
import { type SeedContext, add, between, id, pick } from './context.ts';
import { createOrganizationParty, createPersonParty } from './parties.ts';
import { firstNames } from './party-samples.ts';

/** The insurer becomes a `party_links` row pointing to an organization party of that name. */
export function seedInsurers(context: SeedContext) {
	const { snapshot } = context;
	for (const [partyId, name] of context.insurers) {
		const party = snapshot.parties.find((row) => row.id === partyId);
		if (!party) continue;
		const existingOrg = snapshot.partyOrganizations.find(
			(org) => org.tenantId === party.tenantId && org.name.toLowerCase() === name.toLowerCase(),
		);
		const companyParty = existingOrg
			? snapshot.parties.find((row) => row.id === existingOrg.partyId)!
			: createOrganizationParty(context, party.tenantId, name, ['payer'], {
					email: `info@${name.toLowerCase().replace(/[^a-z]+/g, '')}.ch`,
				});
		const role =
			snapshot.partyRoles.find(
				(entry) => entry.partyId === partyId && (entry.role === 'patient' || entry.role === 'client'),
			)?.role ?? null;
		add(context, 'partyLinks', {
			id: id<PartyLinkId>(context),
			tenantId: party.tenantId,
			partyId: party.id,
			linkedPartyId: companyParty.id,
			kind: 'insurer',
			role,
			note: '',
		});
	}
}

/**
 * Spitex clients get their GP (three practices of the region) and the first ones an emergency contact, so staff see
 * whom to call on their visits.
 */
export function seedCareLinks(context: SeedContext) {
	const { snapshot } = context;
	const clientIds = new Set(
		snapshot.partyRoles.filter((entry) => entry.role === 'client').map((entry) => entry.partyId),
	);
	const clients = snapshot.parties.filter((party) => clientIds.has(party.id));
	const tenantId = clients[0]?.tenantId;
	if (!tenantId) return;
	const doctorParty = (firstName: string, lastName: string, phone: string) =>
		createPersonParty(context, tenantId, ['referrer'], { firstName, lastName, phone, withAddress: false });
	const doctors = [
		doctorParty('Dr. med. Anna', 'Rüegg', '+41 32 384 11 20'),
		doctorParty('Dr. med. Peter', 'Hofstetter', '+41 32 391 44 50'),
		doctorParty('Dr. med. Lena', 'Brunner', '+41 32 355 60 70'),
	];
	const link = (partyId: PartyId, linkedPartyId: PartyId, kind: 'gp' | 'emergency', note = '') =>
		add(context, 'partyLinks', {
			id: id<PartyLinkId>(context),
			tenantId,
			partyId,
			linkedPartyId,
			kind,
			role: 'client',
			note,
		});
	for (const [index, client] of clients.entries()) {
		link(client.id, doctors[index % doctors.length].id, 'gp');
		if (index < 8) {
			const person = snapshot.partyPeople.find((row) => row.partyId === client.id);
			const relative = createPersonParty(context, tenantId, [], {
				firstName: pick(context, firstNames),
				lastName: person?.lastName ?? client.displayName,
				phone: `+41 79 ${between(context, 100, 999)} ${between(context, 10, 99)} ${between(context, 10, 99)}`,
				withAddress: false,
			});
			link(client.id, relative.id, 'emergency', index % 2 ? 'Sohn' : 'Tochter');
		}
	}
}

/** Most clients are active in care; four of them show the other statuses, and what follows from them. */
export function seedClientStatuses(context: SeedContext) {
	const clients = context.snapshot.partyRoles.filter((entry) => entry.role === 'client');
	const others = ['inquiry', 'paused', 'hospital', 'ended'] as const;
	for (const [index, status] of others.entries()) {
		const entry = clients[clients.length - others.length + index];
		if (!entry) continue;
		entry.status = status;
		const facet = context.snapshot.clientFacets.find((f) => f.partyId === entry.partyId);
		if (facet) facet.status = status;
		// Nobody visits a client who is paused, in hospital or no longer in care: the plan from today on is theirs no more.
		if (!canPlanVisit(status))
			context.snapshot.appointments = context.snapshot.appointments.filter(
				(visit) =>
					visit.partyId !== entry.partyId || visit.kind !== 'spitex' || visit.start.slice(0, 10) < context.today,
			);
	}
}
