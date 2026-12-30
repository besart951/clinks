import { contractValues } from '@clinks/domain/contract-context';
import { buildPartyAggregateFromCache } from '../../data/parties/aggregate.ts';
import type { ContractScope } from '@clinks/domain/contracts';
import type { PartyId } from '@clinks/domain/ids';
import type { Tenant } from '@clinks/domain/tenancy';
import type { ContractDemoStore } from './store.ts';
export function demoPlaceholderContext(
	store: ContractDemoStore,
	practice: Tenant,
	partyId: PartyId,
	scope: ContractScope,
	now: Date,
) {
	const aggregate = buildPartyAggregateFromCache(store.db, practice.id, partyId);
	if (!aggregate || aggregate.party.archived) throw store.error();
	const clinical = scope === 'physio' || scope === 'spitex';
	const link = clinical
		? store.db
				.table('partyLinks')
				.filter(
					(l) =>
						l.tenantId === practice.id &&
						l.partyId === partyId &&
						l.kind === 'insurer' &&
						(!l.role || l.role === (scope === 'physio' ? 'patient' : 'client')),
				)

				.toSorted((a, b) => Number(!a.role) - Number(!b.role) || a.id.localeCompare(b.id))[0]
		: null;
	const insurer = link
		? store.db.table('parties').find((p) => p.tenantId === practice.id && p.id === link.linkedPartyId)
		: null;
	const user = store.db.table('users').find((u) => u.id === store.context.actorId());

	const sender = store.db
		.table('mailSenders')
		.filter((s) => s.tenantId === practice.id && s.kind === 'business')
		.toSorted((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.id.localeCompare(b.id))[0];
	return contractValues({
		tenant: practice,
		aggregate,
		scope,
		now,
		insurerName: insurer?.displayName,
		issuer: user,
		senderAddress: sender?.address,
	});
}
