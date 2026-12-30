import type { VisitNeed } from './care.ts';
import { calendarDatesIn } from '../shared/zoned-day.ts';
import { reconcile, validSingleChange, type Reconciliation } from './tour-reconcile.ts';
import type { Change, Occurrence, PreviousPeriod } from './tour-mutations.ts';

export { visitTimes, visitMutationFields, type Change, type Occurrence, type VisitMutation } from './tour-mutations.ts';

type ExistingPlan = PreviousPeriod & {
	tenantId: string;
	partyId: string;
	revision: number;
	retired?: boolean;
	weeklyPlan?: VisitNeed['weeklyPlan'];
};

/** The same checks apply to a preview and to its eventual application under the server lock. */
export function matchesSeries(
	changes: readonly Change[],
	needs: readonly ExistingPlan[],
	tenantId: string,
	partyId: string,
) {
	const existing = new Map(needs.map((n) => [n.id, n]));
	return changes.every((change) => {
		if (change.single) return true;
		const stored = existing.get(change.id);
		if (!stored) return change.revision === 0;
		if (
			stored.tenantId !== tenantId ||
			stored.partyId !== partyId ||
			stored.retired ||
			stored.revision !== change.revision
		)
			return false;
		// Older clients cannot silently remove a weekly schedule they did not load.
		return !(stored.weeklyPlan && !change.weekOnly && change.values && change.values.weeklyPlan === undefined);
	});
}

function summarize({ mutations, protectedRows, versions }: Reconciliation) {
	let created = 0,
		updated = 0,
		removed = 0;
	for (const edit of mutations) {
		if (edit.remove) removed++;
		else if (!edit.existing || edit.existing.planWithdrawn) created++;
		else updated++;
	}
	const protectedVisits = protectedRows
		.filter((r) => r.status !== 'cancelled')
		.map(({ id, start, title, assigneeId }) => ({ id, start, title, assigneeId }));
	return {
		protectedVisits,
		created,
		updated,
		removed,
		protected: protectedRows.length,
		token: versions.sort().join('|'),
	};
}

/** Reconcile each series by its original occurrence. Keep the preview token independent of query order. */
export function planDelta(
	changes: readonly Change[],
	rows: readonly Occurrence[],
	earliest: string,
	zone: string,
	previous: readonly PreviousPeriod[] = [],
) {
	const context = { earliest, zone, localDate: calendarDatesIn(zone) };
	const series = new Set(changes.filter((c) => !c.single).map((c) => c.id));
	const bySeries = Map.groupBy(rows, (r) => r.seriesId);
	const byId = Map.groupBy(rows, (r) => r.id);
	const periods = new Map(previous.map((p) => [p.id, p]));
	const result: Reconciliation = { mutations: [], protectedRows: [], versions: [] };
	for (const change of changes) {
		const current = (change.single ? byId : bySeries).get(change.id) ?? [];
		if (change.single && !validSingleChange(change, current[0], series, context.localDate)) return null;
		const plan = reconcile(change, current, periods.get(change.id), context);
		if (!plan) return null;
		result.mutations.push(...plan.mutations);
		result.protectedRows.push(...plan.protectedRows);
		result.versions.push(...plan.versions);
	}
	return { mutations: result.mutations, summary: summarize(result) };
}
