import type { ReserveState } from '../calendar/reservation.ts';
export { reserveStates, type ReserveState } from '../calendar/reservation.ts';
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

const conflict = { ok: false, reason: 'conflict' } as const;
const invalid = { ok: false, reason: 'invalid' } as const;

function unchanged({ assigneeId, reserveState, candidates }: ReserveSnapshot): ReserveChange {
	return { ok: true, changed: false, assigneeId, reserveState, candidates: [...candidates] };
}

function saveQueue(current: ReserveSnapshot, command: Extract<ReserveCommand, { action: 'save' }>): ReserveChange {
	const { candidates, reserveState, assigneeId } = current;
	const ids = command.userIds;
	const emptyState = current.sourceLabel && !assigneeId ? 'open' : null;
	if (
		ids.length === candidates.length &&
		ids.every((id, i) => id === candidates[i].userId) &&
		(ids.length > 0 || reserveState === emptyState)
	)
		return unchanged(current);
	if (command.revision !== current.revision) return conflict;
	if (new Set(ids).size !== ids.length || ids.some((id) => id === assigneeId || !current.eligibleUserIds.includes(id)))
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

type CandidateCommand = Exclude<ReserveCommand, { action: 'save' }>;

function decide(current: ReserveSnapshot, command: CandidateCommand): ReserveChange {
	const { candidates, reserveState, assigneeId } = current;
	const confirm = command.action !== 'decline';
	const resultStatus = confirm ? 'confirmed' : 'declined';
	const candidate = candidates.find((c) => c.userId === command.userId);
	if (candidate?.status === resultStatus && (resultStatus === 'declined' || assigneeId === command.userId))
		return unchanged(current);
	if (
		command.revision !== current.revision ||
		reserveState !== 'open' ||
		candidates.find((c) => c.status === 'pending')?.userId !== command.userId
	)
		return conflict;
	if (confirm && !current.eligibleUserIds.includes(command.userId)) return invalid;
	return {
		ok: true,
		changed: true,
		assigneeId: confirm ? command.userId : assigneeId,
		reserveState: confirm ? 'confirmed' : 'open',
		candidates: candidates.map((c) => (c.userId === command.userId ? { ...c, status: resultStatus } : c)),
	};
}

function claim(current: ReserveSnapshot, command: CandidateCommand): ReserveChange {
	if (current.assigneeId || current.revision !== command.revision) return conflict;
	if (!current.eligibleUserIds.includes(command.userId)) return invalid;
	// A planner may take an unassigned visit, but must respect the existing queue.
	if (current.candidates.length) return decide(current, command);
	return { ok: true, changed: true, assigneeId: command.userId, reserveState: null, candidates: [] };
}

/** A planner records each decision. The first pending person may decline or take over the visit. */
export function changeReserve(current: ReserveSnapshot, command: ReserveCommand): ReserveChange {
	if (current.status === 'done' || current.status === 'cancelled') return conflict;
	if (command.action === 'save') return saveQueue(current, command);
	if (command.action === 'claim') return claim(current, command);
	return decide(current, command);
}
