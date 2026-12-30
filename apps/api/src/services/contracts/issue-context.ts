import type { Tx } from '@clinks/db/scope';
import { type ContractScope } from '@clinks/domain/contracts';
import { loadPartyAggregate } from '../parties/aggregate.ts';
import { missing } from './common.ts';
import { contractValues } from '@clinks/domain/contract-context';
export async function issueContext(
	tx: Tx,
	tenantId: string,
	partyId: string,
	userId: string | null,
	scope: ContractScope,
	now: Date,
) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['name', 'address', 'vatNumber', 'locale', 'invoiceSettings', 'logoDataUrl'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const aggregate = await loadPartyAggregate(tx, partyId);
	if (!aggregate || aggregate.party.archived) throw missing();
	const clinical = scope === 'physio' || scope === 'spitex';
	const insurer = clinical
		? await tx
				.selectFrom('party_links as l')
				.innerJoin('parties as p', 'p.id', 'l.linkedPartyId')
				.select('p.displayName')
				.where('l.partyId', '=', partyId)
				.where('l.kind', '=', 'insurer')
				.where((eb) => eb.or([eb('l.role', 'is', null), eb('l.role', '=', scope === 'physio' ? 'patient' : 'client')]))
				.orderBy('l.role', 'asc')
				.orderBy('l.id')
				.executeTakeFirst()
		: null;
	const issuer = userId
		? await tx.selectFrom('users').select(['firstName', 'lastName']).where('id', '=', userId).executeTakeFirst()
		: null;
	const sender = await tx
		.selectFrom('mailSenders')
		.select('address')
		.where('kind', '=', 'business')
		.orderBy('isDefault', 'desc')
		.orderBy('id')
		.executeTakeFirst();

	const values = contractValues({
		tenant,
		scope,
		aggregate,
		issuer,
		insurerName: insurer?.displayName,
		senderAddress: sender?.address,
		now,
	});
	return { ...values, logo: tenant.logoDataUrl };
}
