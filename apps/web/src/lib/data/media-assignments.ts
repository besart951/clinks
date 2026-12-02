import type { MediaScope } from '@clinks/domain/media';
import type { NewPlan, ChangePlan, PlanDesk } from '@clinks/contracts/media-assignments';
import type { ApiClient } from './api-client.ts';
import type { WorkspaceCache } from './database.ts';
import type { RequestContext } from './repository.ts';
import { mockPlanDesk } from './mock-media-plans.ts';

export interface MediaAssignmentRepository {
	desk(scope: MediaScope, recipient: string): Promise<PlanDesk>;
	invite(recipient: string, email: string): Promise<string | null>;
	save(scope: MediaScope, recipient: string, input: NewPlan): Promise<void>;
	change(scope: MediaScope, recipient: string, planId: string, input: ChangePlan): Promise<void>;
}
export function mediaAssignmentRepository(
	api: ApiClient | null,
	db: WorkspaceCache,
	ctx: RequestContext,
): MediaAssignmentRepository {
	if (!api) return mockPlanDesk(db, ctx);
	const path = (scope: MediaScope, recipient: string) =>
		'/media/' + scope + '/recipients/' + encodeURIComponent(recipient) + '/plans';
	return {
		desk: (scope, recipient) => api.request('GET', path(scope, recipient)),
		async invite(partyId, email) {
			await api.request('POST', '/media/physio/viewer-invitations', { partyId, email });
			return null;
		},
		save: (scope, recipient, input) => api.request('POST', path(scope, recipient), input),
		change: (scope, recipient, id, input) =>
			api.request('POST', path(scope, recipient) + '/' + encodeURIComponent(id), input),
	};
}
