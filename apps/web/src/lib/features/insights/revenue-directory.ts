import type { ListQueries } from '../../data/workspace-api.ts';
import type { PartyId } from '@clinks/domain/ids';
import { canSeePartyRole } from '@clinks/domain/party-roles';
import { sessionRoleCheck } from '../../data/parties/directory.ts';
import type { Workspace } from '../../workspace-context.ts';

type RevenueDirectoryContext = {
	readonly api: ListQueries<'parties' | 'partyRoles'>;
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule' | 'tenantId'>;
};

function access(workspace: RevenueDirectoryContext) {
	const { session } = workspace;
	if (
		!session.tenantId ||
		!session.hasModule('finance') ||
		!session.can('finance.read') ||
		!session.hasModule('contacts') ||
		!session.can('contacts.read')
	)
		return null;
	const check = sessionRoleCheck(workspace);
	return {
		tenantId: session.tenantId,
		client: canSeePartyRole('client', check),
		patient: canSeePartyRole('patient', check),
	};
}

/** Use only the directory and visible role assignments. No medical records or facets. */
export async function revenueDirectory(workspace: RevenueDirectoryContext) {
	const scope = access(workspace);
	if (!scope) return null;
	const { api } = workspace;
	const [parties, roles] = await Promise.all([
		api.parties.list(),
		scope.client || scope.patient ? api.partyRoles.list((r) => r.role === 'client' || r.role === 'patient') : [],
	]);
	const names = new Map(parties.filter((p) => p.tenantId === scope.tenantId).map((p) => [p.id, p.displayName.trim()]));
	const clients = new Set<PartyId>();
	for (const { role, tenantId, partyId } of roles) {
		if (tenantId === scope.tenantId && (role === 'client' || role === 'patient') && scope[role] && names.get(partyId))
			clients.add(partyId);
	}
	return { scope, clients, names };
}

export type RevenueDirectory = Awaited<ReturnType<typeof revenueDirectory>>;

/** A permission change can precede a quiet data refresh. Hide the previous result immediately. */
export function currentDirectory(workspace: RevenueDirectoryContext, directory?: RevenueDirectory) {
	const scope = access(workspace);
	if (
		!scope ||
		!directory ||
		directory.scope.tenantId !== scope.tenantId ||
		directory.scope.client !== scope.client ||
		directory.scope.patient !== scope.patient
	)
		return null;
	return directory;
}
