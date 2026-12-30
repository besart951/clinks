import { myVisits, toVisitParty, type VisitLinkedParty } from '@clinks/domain/spitex-release';
import type { MyVisits, VisitParty } from '@clinks/domain/care';
import { type TableRequest } from '../../data/database.ts';
import { ApiError } from '../../data/api-error.ts';
import { type RequestContext } from '../../data/repository.ts';

export function demoVisits(db: TableRequest, context: RequestContext): Promise<MyVisits> {
	const timeZone = db.table('tenants').find((tenant) => tenant.id === context.tenantId())?.timeZone ?? 'Europe/Zurich';
	return db.request(() => {
		const tenantId = context.tenantId();
		const actorId = context.actorId();
		if (!tenantId || !actorId || !context.can('spitex.own.read'))
			throw new ApiError('unauthorized', context.localize('error.unauthorized'));
		const own = <T extends { tenantId: string }>(rows: T[]) => rows.filter((row) => row.tenantId === tenantId);
		const clients: VisitParty[] = [];
		const linked: VisitLinkedParty[] = [];
		for (const party of own(db.table('parties'))) {
			const parts = {
				contactPoints: db.table('partyContactPoints').filter((row) => row.partyId === party.id),
				addresses: db.table('partyAddresses').filter((row) => row.partyId === party.id),
			};
			const client = toVisitParty(party, parts);
			clients.push(client);
			linked.push({ id: party.id, displayName: party.displayName, phone: client.phone });
		}
		return myVisits(
			{
				appointments: own(db.table('appointments')),
				clients,
				releases: own(db.table('weekReleases')),
				links: own(db.table('partyLinks')).filter((row) => row.role === null || row.role === 'client'),
				linked,
			},
			actorId,
			timeZone,
		);
	});
}
