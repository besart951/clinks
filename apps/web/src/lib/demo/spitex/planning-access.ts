import { planningChecks, type PlanningPermission } from '@clinks/domain/spitex-capacity';
import type { RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';

export function planningCaller(ctx: RequestContext, operation: PlanningPermission) {
	const caller = allowedCaller(ctx, 'spitex.read');
	if (!ctx.booked('spitex') || !planningChecks[operation]((p) => ctx.can(p)))
		throw mockError(ctx, 'forbidden', 'error.forbidden');
	return caller;
}
