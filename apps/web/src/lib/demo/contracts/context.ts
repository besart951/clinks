import { buildPartyAggregateFromCache } from '../../data/parties.ts';
import { bestPhone, toContactable } from '@clinks/domain/party-contactable';
import { formatAddress } from '@clinks/domain/address';
import type { ContractScope, ContractPlaceholderContext } from '@clinks/domain/contracts';
import type { PartyId } from '@clinks/domain/ids';
import type { Tenant } from '@clinks/domain/tenancy';
import type { ContractDemoStore } from './store.ts';
export function demoPlaceholderContext(
	store: ContractDemoStore,
	practice: Tenant,
	partyId: PartyId,
	scope: ContractScope,
	now: Date,
): ContractPlaceholderContext {
	const aggregate = buildPartyAggregateFromCache(store.db, practice.id, partyId);
	if (!aggregate || aggregate.party.archived) throw store.error();
	const clinical = scope === 'physio' || scope === 'spitex';
	const contact = toContactable(aggregate, clinical ? 'care' : scope === 'finance' ? 'billing' : 'general'),
		identity = aggregate.identity;
	const person = identity.kind === 'person' ? identity.person : null;
	const health = scope === 'physio' ? aggregate.facets.patient : scope === 'spitex' ? aggregate.facets.client : null;
	const link = clinical
		? store.db
				.table('partyLinks')
				.find(
					(l) =>
						l.tenantId === practice.id &&
						l.partyId === partyId &&
						l.kind === 'insurer' &&
						(!l.role || l.role === (scope === 'physio' ? 'patient' : 'client')),
				)
		: null;
	const insurer = link
		? store.db.table('parties').find((p) => p.tenantId === practice.id && p.id === link.linkedPartyId)
		: null;
	const user = store.db.table('users').find((u) => u.id === store.context.actorId());
	return {
		'practice.name': practice.name,
		'practice.address': formatAddress(practice.address),
		'practice.uid': practice.vatNumber,
		'practice.email': practice.invoiceSettings.replyTo ?? '',
		'party.firstName': person?.firstName ?? '',
		'party.lastName': person?.lastName ?? contact.displayName,
		'party.salutation': person?.salutation,
		'party.birthDate': person?.birthday ?? '',
		'party.email': contact.email ?? '',
		'party.phone': bestPhone(contact) ?? '',
		'party.address': contact.address ? formatAddress(contact.address) : '',
		'party.ahv': health?.ahvNumber,
		'party.insurer': insurer?.displayName,
		'issuer.name': user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : practice.name,
		'issue.date': new Intl.DateTimeFormat(practice.locale, { dateStyle: 'medium', timeZone: 'Europe/Zurich' }).format(
			now,
		),
	};
}
