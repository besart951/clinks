import type { PlanView } from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { TableReader } from '../../data/database.ts';
import { planStore, type PlanSource, type Position, type SavedPosition } from './plan-store.ts';
import { clips, library } from './plan-library.ts';
import { publicationIndex } from './publication-index.ts';

/** A withdrawal can put a different exercise at the same index. Legacy bookmarks refer to the original plan. */
function resumePosition(plan: PlanView, available: PlanView['clips'], progress?: SavedPosition): Position | null {
	const saved: SavedPosition | null = progress ?? plan.position;
	if (!saved) return null;
	const original = saved.exercise ?? plan.clips[saved.index];
	const current = available[saved.index];
	if (
		!original ||
		!current ||
		original.versionId !== current.versionId ||
		original.playlistVersionId !== current.playlistVersionId ||
		original.entryId !== current.entryId
	)
		return null;
	return { index: saved.index, seconds: saved.seconds };
}

export function mockPersonalPortal(source: PlanSource, db: TableReader, ctx: ViewerContext, recipient: string) {
	const store = planStore(source, ctx),
		today = store.today(db),
		saved = store.positions();
	const index = publicationIndex(library(db, ctx));
	return store
		.load()
		.plans.filter((p) => p.recipient === recipient && !p.revoked && p.startsOn <= today && today <= p.through)
		.flatMap(({ recipient: _, ...plan }) => {
			const available = clips(index, plan.targets);
			if (!available.length) return [];
			const visible = new Set(available.map((c) => c.playlistVersionId ?? c.versionId));
			return [
				{
					...plan,
					targets: plan.targets.filter((t) => visible.has(t.id)),
					clips: available,
					position: resumePosition(plan, available, saved[plan.id]),
				},
			];
		});
}

export function mockPlanPosition(
	source: PlanSource,
	db: TableReader,
	ctx: ViewerContext,
	recipient: string,
	id: string,
	position: Position,
) {
	const clip = mockPersonalPortal(source, db, ctx, recipient).find((p) => p.id === id)?.clips[position.index];
	if (!clip) return false;
	const store = planStore(source, ctx);
	const { versionId, playlistVersionId, entryId } = clip;
	store.savePositions({
		...store.positions(),
		[id]: { ...position, exercise: { versionId, playlistVersionId, entryId } },
	});
	return true;
}
