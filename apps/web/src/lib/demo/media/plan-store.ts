import type { PlanView } from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { DemoRecords } from '../record-store.ts';
import type { TableReader } from '../../data/database.ts';

export type StoredPlan = PlanView & { recipient: string };
export type DemoPlans = { plans: StoredPlan[]; ops: Record<string, string> };
export type Position = NonNullable<PlanView['position']>;
export type SavedPosition = Position & {
	exercise?: Pick<PlanView['clips'][number], 'versionId' | 'playlistVersionId' | 'entryId'>;
};
export type PlanSource = { records: DemoRecords; now: () => number };
const slot = (ctx: ViewerContext) => 'clinks.demo.personal-plans.' + ctx.tenantId + '.' + ctx.scope;

export function planStore({ records, now }: PlanSource, ctx: ViewerContext) {
	const key = slot(ctx);
	// A guest's playback updates must never write a stale copy of a revoked plan.
	const positionKey = key + '.positions';
	return {
		load: () => records.read<DemoPlans>(key, { plans: [], ops: {} }),
		save(data: DemoPlans, resetPosition?: string) {
			if (resetPosition === undefined) return records.commit([key, data]);
			const positions = records.read<Record<string, SavedPosition>>(positionKey, {});
			delete positions[resetPosition];
			records.commit([key, data], [positionKey, positions]);
		},
		positions: () => records.read<Record<string, SavedPosition>>(positionKey, {}),
		savePositions: (positions: Record<string, SavedPosition>) => records.commit([positionKey, positions]),
		today(db: TableReader) {
			const timeZone = db.table('tenants').find((t) => t.id === ctx.tenantId)?.timeZone ?? 'Europe/Zurich';
			return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
				now(),
			);
		},
	};
}
