import { billingLink } from '@clinks/domain/client-insurance';
import { fileChecks } from '@clinks/domain/client-checklist';
import { canSeeFacet } from '@clinks/domain/party-facets';
import { sessionRoleCheck } from '../../data/parties.ts';
import { tenantZone } from '../../state/tenant-day.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import type { ContactLinksModel } from '../contacts/contact-links.svelte.ts';
import type { ClientFileModel } from './clients.svelte.ts';

/** All data already belongs to the open file. Do not turn hidden or unsynced information into gaps. */
export function clientChecklist(workspace: Workspace, model: ClientFileModel, links: ContactLinksModel) {
	const { session, sync } = workspace;
	const { tenantId } = session;
	const file = model.resource.data;
	const orders = model.orders;
	const contacts = session.can('contacts.read');
	if (
		!tenantId ||
		!file ||
		file.client.party.tenantId !== tenantId ||
		model.resource.status !== 'ready' ||
		(sync && !sync.lastSyncedAt) ||
		!canSeeFacet('client', sessionRoleCheck(workspace)) ||
		orders.resource.status !== 'ready' ||
		!orders.resource.data ||
		(contacts && links.resource.status !== 'ready')
	)
		return null;
	const { client, visits } = file;
	const { identity, facets } = client.aggregate;
	const insurerKnown = contacts
		? !!links.resource.data?.links.some(
				(link) =>
					link.partyId === client.id &&
					billingLink(link, tenantId) &&
					links.parties.some(
						(party) => party.id === link.linkedPartyId && party.party.tenantId === tenantId && !party.party.archived,
					),
			)
		: null;
	return fileChecks({
		master: contacts
			? {
					...client.care,
					name: identity.kind === 'person' ? identity.person.lastName : identity.organization.name,
					birthday: identity.kind === 'person' ? (identity.person.birthday ?? null) : undefined,
				}
			: undefined,
		insurance: { facet: facets.client, insurerKnown },
		care: {
			partyId: client.id,
			visits,
			orders: orders.resource.data.orders,
			today: orders.day.value,
			zone: tenantZone(session),
		},
	});
}
