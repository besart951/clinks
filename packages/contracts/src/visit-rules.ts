import { z } from 'zod';
import { spitexServices } from '@clinks/domain/appointments';
const day = z.iso.date(),
	time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);
const weekdays = z.array(z.int().min(1).max(7)).min(1).max(7);
const arrival = z.object({ from: time, to: time }).refine((w) => w.from <= w.to);
const edit = z.strictObject({
	kind: z.literal('edit'),
	from: day,
	days: weekdays,
	title: z.string().trim().min(1).max(200),
	durationMinutes: z.int().min(1).max(1440),
	startTime: time,
	service: z.enum(spitexServices).nullable(),
	arrivalWindow: arrival.nullable(),
});
const assign = z
	.strictObject({
		kind: z.literal('assign'),
		from: day,
		until: day.nullable(),
		interval: z.int().positive().max(32767),
		unit: z.enum(['days', 'weeks']),
		days: weekdays.optional(),
		userId: z.uuid(),
	})
	.refine((r) => (!r.until || r.until >= r.from) && (!r.days || r.unit === 'weeks'));
export const visitRuleChange = z.strictObject({
	revision: z.int().positive(),
	action: z.discriminatedUnion('kind', [edit, assign, z.strictObject({ kind: z.literal('revoke'), ruleId: z.uuid() })]),
	visits: z.array(z.strictObject({ id: z.uuid(), revision: z.int().positive(), include: z.boolean() })).max(1000),
});
export const visitRuleResult = z.object({ changed: z.int(), conflicts: z.int() });
export type VisitRuleChange = z.infer<typeof visitRuleChange>;
export type VisitRuleResult = z.infer<typeof visitRuleResult>;
