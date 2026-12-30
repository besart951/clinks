import { publicRoutes } from '@clinks/contracts/public-links';
import { type MediaScope } from '@clinks/domain/media';
import type { TableReader } from '../../data/database.ts';
import type { MediaAssignmentRepository } from '../../data/media/assignments.ts';
import { type RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import { issueMockViewerInvitation } from './viewer-invitations.ts';
import { deliveryAddress } from './patient-identity.ts';
import { type PlanSource } from './plan-store.ts';
import { writePlan } from './plan-commands.ts';
import { playlistUpdates } from './plan-index.ts';
import { planSubject } from './plan-subject.ts';

export function mockPlanDesk(db: TableReader, ctx: RequestContext, source: PlanSource): MediaAssignmentRepository {
	const subject = (scope: MediaScope, id: string) => planSubject(db, ctx, source, scope, id);
	return {
		async updates(playlistId, cursor) {
			return playlistUpdates(db, ctx, source, playlistId, cursor);
		},
		async desk(scope, id) {
			const { store, area: _area, versions: _versions, ...details } = subject(scope, id);
			return { ...details, plans: store.load().plans.filter((p) => p.recipient === id) };
		},
		async invite(id, raw) {
			const { enabled, area } = subject('physio', id),
				email = raw.trim().toLowerCase();
			if (!enabled || !deliveryAddress(db, area.tenantId, id, email))
				throw mockError(ctx, 'conflict', 'error.media_viewer.address');
			const invitation = issueMockViewerInvitation(source.records, area, id, email, source.now());
			return publicRoutes.mediaViewer(area.tenantId, 'physio', invitation);
		},
		async save(scope, id, input) {
			writePlan(ctx, subject(scope, id), id, input.planId, input);
		},
		async change(scope, id, planId, input) {
			writePlan(ctx, subject(scope, id), id, planId, input);
		},
	};
}
