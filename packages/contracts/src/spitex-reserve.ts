import { reserveCandidateStatuses, type ReserveSnapshot } from '@clinks/domain/spitex-reserve';
import { z } from 'zod';

export const reserveCandidate = z.object({
	userId: z.uuid(),
	status: z.enum(reserveCandidateStatuses),
});
export const reserveView = z.object({
	revision: z.int().positive(),
	sourceLabel: z.string().nullable(),
	candidates: z.array(reserveCandidate),
	confirmedUserId: z.uuid().nullable(),
	eligibleUserIds: z.array(z.uuid()),
});
export const reserveSaveInput = z.object({
	revision: z.int().positive(),
	userIds: z
		.array(z.uuid())
		.max(100)
		.refine((ids) => new Set(ids).size === ids.length),
});
export const reserveDecisionInput = z.object({ revision: z.int().positive(), userId: z.uuid() });
export type ReserveView = z.infer<typeof reserveView>;
export type ReserveSaveInput = z.infer<typeof reserveSaveInput>;
export type ReserveDecisionInput = z.infer<typeof reserveDecisionInput>;

type ReserveSelection = Pick<
	ReserveSnapshot,
	'revision' | 'sourceLabel' | 'assigneeId' | 'reserveState' | 'candidates'
>;

/** The same public response after reading, editing or claiming a visit. */
export function projectReserve(selection: ReserveSelection, team: readonly string[]): ReserveView {
	const { revision, sourceLabel, candidates, assigneeId, reserveState } = selection;
	return {
		revision,
		sourceLabel,
		candidates: candidates.map(({ userId, status }) => ({ userId, status })),
		confirmedUserId: reserveState === 'confirmed' ? assigneeId : null,
		eligibleUserIds: team.filter((id) => id !== assigneeId),
	};
}
