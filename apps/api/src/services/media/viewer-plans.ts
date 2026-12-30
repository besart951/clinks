import { inScope, type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import type { z } from 'zod';
import type * as dto from '@clinks/contracts/media-assignments';
import type { ViewerContext } from '@clinks/contracts/media-viewer';
import type { Services } from '../context.ts';
import { startTraining, saveTraining, programsWithProgress } from './training.ts';
import { subscriptionPrograms } from './subscriptions.ts';
import { readPlans } from './plan-reads.ts';
import { missingViewer, resolveMediaViewer, viewerModes } from './viewer-identity.ts';

export function viewerPlans(services: Pick<Services, 'db' | 'now'>) {
	function withPlans<T>(
		ctx: ViewerContext,
		token: string | undefined,
		work: (tx: Tx, viewerId: string, plans: dto.PlanView[], now: Date) => Promise<T>,
		options?: { readOnlySnapshot: true },
	) {
		return inScope(
			services.db,
			{ tenantId: ctx.tenantId, userId: null },
			async (tx) => {
				const now = services.now();
				const viewer = await resolveMediaViewer(tx, ctx, token, now);
				const plans =
					!(await viewerModes(tx, ctx)).personalAssignments || (ctx.scope === 'physio' && !viewer.linkedPatient)
						? []
						: await readPlans(tx, ctx, viewer.viewerId, true, now);
				const subscriptions = await subscriptionPrograms(tx, viewer, now);
				return work(tx, viewer.viewerId, [...plans, ...subscriptions], now);
			},
			options,
		);
	}

	return {
		list(ctx: ViewerContext, token: string | undefined) {
			return withPlans(ctx, token, (tx, viewerId, plans) => programsWithProgress(tx, { ...ctx, viewerId }, plans), {
				readOnlySnapshot: true,
			});
		},
		start(
			ctx: ViewerContext,
			token: string | undefined,
			planId: string,
			{ resumeId, access }: z.infer<typeof dto.openTraining>,
		) {
			return withPlans(ctx, token, async (tx, viewerId, programs, now) => {
				const p = programs.find((row) => row.id === planId && (row.access ?? 'personal') === (access ?? 'personal'));
				if (!p) throw missingViewer();
				return startTraining(tx, { ...ctx, viewerId }, p, now, resumeId);
			});
		},
		save(
			ctx: ViewerContext,
			token: string | undefined,
			planId: string,
			{ index, seconds, trainingId }: z.infer<typeof dto.planPosition>,
		) {
			return withPlans(ctx, token, async (tx, viewerId, plans, now) => {
				if (trainingId) return saveTraining(tx, { ...ctx, viewerId }, planId, trainingId, index, seconds, now);
				if (!plans.find((p) => p.id === planId)?.clips[index]) throw missingViewer();
				await sql`UPDATE auth.media_plans SET position_index=${index},position_seconds=${seconds} WHERE id=${planId} AND viewer_id=${viewerId} AND NOT revoked`.execute(
					tx,
				);
			});
		},
	};
}
