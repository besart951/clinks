import { validWindows } from '@clinks/domain/spitex-capacity';
import { z } from 'zod';
const monday = z.iso.date().refine((d) => new Date(d + 'T00:00Z').getUTCDay() === 1);
export const capacityQuery = z.object({ weekStart: monday });
const windowList = z
	.array(
		z.strictObject({
			weekday: z.int().min(1).max(7),
			startMinute: z.int().min(0).max(1439),
			endMinute: z.int().min(1).max(1440),
		}),
	)
	.max(70)
	.refine(validWindows);
export const saveWindowsInput = z.strictObject({
	weekStart: monday,
	userId: z.uuid(),
	revision: z.int().nonnegative(),
	windows: windowList,
});
export const capacityPlan = z.object({
	weekStart: monday,
	timeZone: z.string(),
	people: z.array(
		z.object({
			userId: z.uuid(),
			revision: z.int().nonnegative(),
			windows: windowList,
			days: z
				.array(
					z.object({
						date: z.iso.date(),
						target: z.int().nonnegative().nullable(),
						absence: z.enum(['none', 'half', 'full']),
						blockedHalf: z.enum(['am', 'pm']).optional(),
					}),
				)
				.length(7),
		}),
	),
});
export type WindowChange = z.infer<typeof saveWindowsInput>;
