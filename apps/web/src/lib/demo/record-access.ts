import type { WorkspaceCache } from '../data/database.ts';
import { repeatWindow, type RecordAccessLog } from '../data/record-access.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';

/**
 * The demo's access log: an entry in its own audit table, under the API's rule of one entry per person and file
 * within the repeat window.
 */
export function demoRecordAccess(db: WorkspaceCache, ctx: RequestContext): RecordAccessLog {
	return {
		opened(partyId) {
			const [tenantId, actorId] = [ctx.tenantId(), ctx.actorId()];
			if (!tenantId || !actorId) return;
			// Like a request to the API: it runs behind the screen and never fails it.
			void db
				.request(() => {
					const party = db.table('parties').find((row) => row.id === partyId && row.tenantId === tenantId);
					const since = new Date(Date.now() - repeatWindow).toISOString();
					const repeated = db
						.table('audit')
						.some(
							(entry) =>
								entry.action === 'party.opened' &&
								entry.actorId === actorId &&
								entry.target.id === partyId &&
								entry.createdAt > since,
						);
					if (!party || repeated) return;
					appendAudit(db, {
						tenantId,
						actorId,
						action: 'party.opened',
						target: { kind: 'party', id: partyId, label: party.displayName },
					});
				}, ['audit'])
				.catch(() => undefined);
		},
	};
}
