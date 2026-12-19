import { missingVisitReports } from '@clinks/domain/missing-services';
import type { AppointmentId, TenantId } from '@clinks/domain/ids';
import type { ClinicalNote } from '@clinks/domain/physio';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace.svelte.ts';
import { careTimeZone, type CareMonths } from './care-services.svelte.ts';

type ReportWorkspace = Pick<Workspace, 'db' | 'api'> & {
	session: Pick<Workspace['session'], 'tenant' | 'user' | 'can'>;
};

export function mayReviewReports(readable: boolean, sync: { lastSyncedAt: Date | null } | null) {
	return readable && (!sync || !!sync.lastSyncedAt);
}

/** A failed or restricted note load must not turn every completed visit into a missing report. */
export class VisitReports {
	readonly source: Resource<{ tenantId: TenantId; notes: ClinicalNote[]; names: Map<string, string> }>;
	readonly #workspace: ReportWorkspace;
	readonly #months: CareMonths;
	busy = $state(false);

	constructor(workspace: ReportWorkspace, months: CareMonths) {
		this.#workspace = workspace;
		this.#months = months;
		this.source = new Resource(workspace.db, ['notes', 'memberships', 'users'], async () => {
			const tenantId = workspace.session.tenant!.id;
			const [notes, people] = await Promise.all([
				workspace.api.spitexNotes.list((row) => row.kind === 'spitex' && row.tenantId === tenantId),
				workspace.api.people(),
			]);
			return { tenantId, notes, names: new Map(people.map((p) => [p.id, p.name])) };
		});
	}

	get timeZone() {
		return careTimeZone(this.#workspace);
	}

	readonly rows = $derived.by(() => {
		const data = this.#months.resource.data;
		const source = this.source.data;
		const session = this.#workspace.session;
		if (!data || !source || source.tenantId !== session.tenant?.id || !session.can('spitex.read')) return [];
		const { tenantId } = source;
		const scope = { tenantId, month: this.#months.month, timeZone: this.timeZone };
		const clients = new Map(data.parties.filter((p) => p.tenantId === tenantId).map((p) => [p.id, p.displayName]));
		const closed = new Set(
			data.months.filter((m) => m.tenantId === tenantId && m.month === scope.month).map((m) => m.partyId),
		);
		return missingVisitReports(scope, data.visits, source.notes).flatMap((row) => {
			const client = clients.get(row.partyId);
			const assignee = row.visit.assigneeId && source.names.get(row.visit.assigneeId);
			return client ? [{ ...row, client, assignee, closed: closed.has(row.partyId) }] : [];
		});
	});

	current(id: AppointmentId, revision: number) {
		return this.rows.find((row) => row.visit.id === id && row.visit.revision === revision);
	}

	async append(entry: ReportEntry, text: string) {
		const { session, api } = this.#workspace;
		const row = this.current(entry.visit.id, entry.visit.revision);
		if (this.busy || !row || !session.can('spitex.write') || !session.user || !text.trim()) return false;
		this.busy = true;
		try {
			await api.spitexNotes.create({
				kind: 'spitex',
				partyId: row.partyId,
				appointmentId: row.visit.id,
				date: row.day,
				authorId: session.user.id,
				assessment: text.trim(),
				subjective: '',
				objective: '',
				plan: '',
			});
			return true;
		} finally {
			this.busy = false;
		}
	}
}

export type ReportEntry = VisitReports['rows'][number];
