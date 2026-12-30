/** These predicates also run on partially decoded offline edits, before schema validation. */
type Week = { userId?: unknown; weekStart?: unknown; status?: unknown };
type Day = { kind?: unknown; date?: unknown; half?: unknown; vacationRequestId?: unknown };

export function weekDecision(
	before: Week | null,
	after: Week | null,
	actorId: string | null,
	canApprove: boolean,
): 'write' | 'approve' | 'deny' {
	if (!after) {
		if (!before || canApprove) return 'write';
		return actorId && before.userId === actorId && before.status === 'submitted' ? 'write' : 'deny';
	}
	if (after.status === 'approved') {
		// The approver may decide only the submitted week of the same person.
		return canApprove && before && before.userId === after.userId && before.weekStart === after.weekStart
			? 'approve'
			: 'deny';
	}
	return !before && actorId && after.userId === actorId ? 'write' : 'deny';
}

/** Only the vacation workflow can create, move, resize or remove a booked day. */
export function changesVacation(before: Day | null, after: Day | null) {
	if (before?.kind !== 'vacation' && after?.kind !== 'vacation') return false;
	if (!before || !after) return true;
	return (
		before.kind !== after.kind ||
		before.date !== after.date ||
		before.half !== after.half ||
		before.vacationRequestId !== after.vacationRequestId
	);
}
