import { z } from 'zod';
import { vacationStatuses } from '@clinks/domain/vacations';

const date = z.iso.date().refine((v) => v >= '2000-01-01' && v <= '2100-12-31');
export const vacationInput = z.object({
	userId: z.uuid(),
	startsOn: date,
	endsOn: date,
	startsPm: z.boolean(),
	endsAm: z.boolean(),
	note: z.string().trim().max(500),
});
export const vacationRow = vacationInput.extend({
	status: z.enum(vacationStatuses),
	reason: z.string().max(500),
	decidedBy: z.uuid().nullable(),
	decidedAt: z.iso.datetime().nullable(),
});
const ref = { id: z.uuid(), revision: z.int().positive() };
export const vacationCommand = z.discriminatedUnion('action', [
	z.object({ action: z.literal('direct'), input: vacationInput, confirm: z.boolean() }),
	z.object({ action: z.literal('approve'), ...ref, confirm: z.boolean() }),
	z.object({ action: z.literal('withdraw'), ...ref }),
	z.object({ action: z.enum(['reject', 'cancel']), ...ref, reason: z.string().trim().min(1).max(500) }),
]);
export const vacationResult = z.object({ conflicts: z.int().nonnegative(), saved: z.boolean() });
export type VacationCommand = z.infer<typeof vacationCommand>;
export type VacationInput = z.infer<typeof vacationInput>;
export type VacationResult = z.infer<typeof vacationResult>;
