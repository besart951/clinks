export const reserveStates = ['open', 'confirmed'] as const;
export type ReserveState = (typeof reserveStates)[number];
export const reserveCandidateStatuses = ['pending', 'declined', 'confirmed'] as const;
export type ReserveCandidate = { userId: string; status: (typeof reserveCandidateStatuses)[number] };

export interface ReserveSnapshot {
	revision: number;
	status: string;
	assigneeId: string | null;
	reserveState: ReserveState | null;
	sourceLabel: string | null;
	candidates: readonly ReserveCandidate[];
	eligibleUserIds: readonly string[];
}

export type ReserveCommand =
	| { action: 'save'; revision: number; userIds: readonly string[] }
	| { action: 'confirm' | 'decline' | 'claim'; revision: number; userId: string };

type ReserveChange =
	| { ok: false; reason: 'conflict' | 'invalid' }
	| {
			ok: true;
			changed: boolean;
			assigneeId: string | null;
			reserveState: ReserveState | null;
			candidates: ReserveCandidate[];
	  };

/** A planner records each decision. The first pending person may decline or take over the visit. */
export function changeReserve(current: ReserveSnapshot, command: ReserveCommand): ReserveChange {
	const { status, reserveState, candidates, assigneeId } = current;
	const conflict = { ok: false, reason: 'conflict' } as const;
	const invalid = { ok: false, reason: 'invalid' } as const;
	const unchanged = (): ReserveChange => ({
		ok: true,
		changed: false,
		assigneeId,
		reserveState,
		candidates: [...candidates],
	});
	if (status === 'done' || status === 'cancelled') return conflict;

	if (command.action === 'save') {
		const ids = command.userIds;
		const emptyState = current.sourceLabel && !assigneeId ? 'open' : null;
		if (
			ids.length === candidates.length &&
			ids.every((id, i) => id === candidates[i].userId) &&
			(ids.length > 0 || reserveState === emptyState)
		)
			return unchanged();
		if (command.revision !== current.revision) return conflict;
		if (
			new Set(ids).size !== ids.length ||
			ids.some((id) => id === assigneeId || !current.eligibleUserIds.includes(id))
		)
			return invalid;
		const declined = new Set(
			reserveState === 'open' ? candidates.filter((c) => c.status === 'declined').map((c) => c.userId) : [],
		);
		return {
			ok: true,
			changed: true,
			assigneeId,
			reserveState: ids.length ? 'open' : emptyState,
			candidates: ids.map((userId) => ({ userId, status: declined.has(userId) ? 'declined' : 'pending' })),
		};
	}
	// A planner may take an unassigned visit, but must respect the existing queue.
	if (command.action === 'claim') {
		if (assigneeId || current.revision !== command.revision) return conflict;
		if (!current.eligibleUserIds.includes(command.userId)) return invalid;
		if (candidates.length) return changeReserve(current, { ...command, action: 'confirm' });
		return { ok: true, changed: true, assigneeId: command.userId, reserveState: null, candidates: [] };
	}
	const resultStatus = command.action === 'confirm' ? 'confirmed' : 'declined';
	const candidate = candidates.find((c) => c.userId === command.userId);
	if (candidate?.status === resultStatus && (resultStatus === 'declined' || assigneeId === command.userId))
		return unchanged();
	if (
		command.revision !== current.revision ||
		reserveState !== 'open' ||
		candidates.find((c) => c.status === 'pending')?.userId !== command.userId
	)
		return conflict;
	if (command.action === 'confirm' && !current.eligibleUserIds.includes(command.userId)) return invalid;
	return {
		ok: true,
		changed: true,
		assigneeId: command.action === 'confirm' ? command.userId : assigneeId,
		reserveState: command.action === 'confirm' ? 'confirmed' : 'open',
		candidates: candidates.map((c) => (c.userId === command.userId ? { ...c, status: resultStatus } : c)),
	};
}
