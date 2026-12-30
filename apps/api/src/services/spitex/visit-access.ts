import { ApiError, forbidden } from '../../errors.ts';

interface VisitAccess {
	partyId: string | null;
	assigneeId: string | null;
	kind: string;
	published: boolean;
}

/** Staff may only record on their own released visit of the same client. */
export function assertAccessibleVisit<T extends VisitAccess>(
	visit: T | undefined,
	partyId: unknown,
	actor: { planner: boolean; userId: string },
): asserts visit is T {
	if (!visit && !actor.planner) throw forbidden();
	if (!visit || visit.kind !== 'spitex' || visit.partyId !== partyId)
		throw new ApiError(400, 'error.validation', { appointmentId: 'error.validation' });
	if (!actor.planner && (visit.assigneeId !== actor.userId || !visit.published)) throw forbidden();
}
