import { reserveCandidateStatuses } from '@clinks/domain/spitex-reserve';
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
