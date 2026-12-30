import type { AuditEntry, AuditTargetKind } from '@clinks/domain/activity';
import { addDays, toCalendarDate, today } from '@clinks/domain/dates';
import { Resource } from '../../state/resource.svelte.ts';
import type { Workspace } from '../../workspace-context.ts';

type ActivityContext = Pick<Workspace, 'changes'> & {
	readonly api: Pick<Workspace['api'], 'audit'>;
};

/** The usual periods are one tap; «Zeitraum» opens two date fields for anything else. */
export const activityPeriods = ['all', 'today', 'week', 'month', 'custom'] as const;
export type ActivityPeriod = (typeof activityPeriods)[number];
const periodDays = { today: 0, week: 6, month: 29 } satisfies Record<Exclude<ActivityPeriod, 'all' | 'custom'>, number>;

/** The tenant's audit log, filtered in the browser like the real API filters in PostgreSQL. */
export class ActivityModel {
	readonly resource: Resource<AuditEntry[]>;
	actor = $state('');
	kind = $state<AuditTargetKind | ''>('');
	period = $state<ActivityPeriod>('all');
	from = $state('');
	to = $state('');
	search = $state('');
	limit = $state(50);

	constructor(workspace: ActivityContext) {
		this.resource = new Resource(workspace.changes, ['audit'], async () =>
			(await workspace.api.audit.list()).sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
		);
	}

	/** A preset sets the range up to today; «custom» keeps the dates for the person to set. */
	choosePeriod(period: ActivityPeriod, now = new Date()): void {
		this.period = period;
		if (period === 'custom') return;
		this.to = '';
		this.from = period === 'all' ? '' : addDays(today(now), -periodDays[period]);
	}

	get kinds(): AuditTargetKind[] {
		return [...new Set((this.resource.data ?? []).map((entry) => entry.target.kind))].sort();
	}

	get filtered(): AuditEntry[] {
		const query = this.search.trim().toLowerCase();
		// The day of an entry is the local one, as the presets count local days.
		return (this.resource.data ?? []).filter(
			(entry) =>
				(!this.actor || entry.actorId === this.actor) &&
				(!this.kind || entry.target.kind === this.kind) &&
				(!this.from || toCalendarDate(entry.createdAt) >= this.from) &&
				(!this.to || toCalendarDate(entry.createdAt) <= this.to) &&
				(!query || `${entry.action} ${entry.target.label}`.toLowerCase().includes(query)),
		);
	}

	get visible(): AuditEntry[] {
		return this.filtered.slice(0, this.limit);
	}
}
