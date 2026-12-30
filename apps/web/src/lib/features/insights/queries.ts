import type { Workspace } from '../../workspace-context.ts';
import { sessionScope } from '../../data/session-scope.ts';
import { needsAppointments, insightAccess } from './access.ts';
import { currentDirectory, revenueDirectory } from './revenue-directory.ts';
import type { ListQueries } from '../../data/workspace-api.ts';

export interface InsightSource {
	readonly api: ListQueries<'appointments' | 'invoices' | 'parties' | 'partyRoles' | 'workBlocks'> &
		Pick<Workspace['api'], 'people'>;
	readonly session: Pick<Workspace['session'], 'can' | 'hasModule' | 'tenantId' | 'user'>;
	t(key: string): string;
}

export async function insightRows(source: InsightSource) {
	const access = insightAccess(source.session);
	const { api } = source;
	const scope = sessionScope(source);
	const [invoices, appointments, blocks, people, directory] = await Promise.all([
		access.finance ? api.invoices.list() : [],
		needsAppointments(access) ? api.appointments.list() : [],
		access.team ? api.workBlocks.list() : [],
		access.team ? api.people() : [],
		access.contacts ? revenueDirectory(source) : null,
	]);
	scope.check();
	return { active: scope.active, invoices, appointments, blocks, people, directory };
}

export type InsightData = Awaited<ReturnType<typeof insightRows>>;

/** A previous successful read can outlive its session or contact permissions while the next read is pending. */
export function currentRows(source: InsightSource, data?: InsightData | null) {
	if (!data?.active()) return null;
	const { invoices, appointments, blocks, people, directory } = data;
	return { invoices, appointments, blocks, people, directory: currentDirectory(source, directory) };
}

export type InsightRows = ReturnType<typeof currentRows>;
