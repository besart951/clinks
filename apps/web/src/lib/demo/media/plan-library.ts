import { publicationIndex } from './publication-index.ts';
import { entryText } from '@clinks/contracts/media-editorial';
import { exampleClip } from './examples.ts';
import { type PlanView, type PlanDesk } from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { TableReader } from '../../data/database.ts';

export function library(db: TableReader, ctx: ViewerContext) {
	return db.table('mediaEditorial').find((x) => x.tenantId === ctx.tenantId && x.scope === ctx.scope);
}
export function clips(index: ReturnType<typeof publicationIndex>, targets: PlanDesk['options']) {
	const out: PlanView['clips'] = [];
	for (const t of targets) {
		const pub = index.get(t.kind, t.id);
		if (!pub?.draft.personalEligible) continue;
		const items = t.kind === 'video' ? [{ mediaVersionId: t.id, pauseSeconds: 0, repetitions: 1 }] : pub.draft.entries;
		for (const i of items) {
			const v = index.get('video', i.mediaVersionId);
			if (!v?.draft.personalEligible) continue;
			out.push({
				...exampleClip(v.draft.sourceVersionId),
				versionId: v.id,
				cover: v.draft.cover,
				...entryText(v.draft, i),
				playlistVersionId: t.kind === 'video' ? null : t.id,
				pauseSeconds: i.pauseSeconds,
				repetitions: i.repetitions,
			});
		}
	}
	return out;
}
