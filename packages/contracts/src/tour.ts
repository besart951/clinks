import { z } from 'zod';
import { spitexServices } from '@clinks/domain/appointments';
import { projectedEnd, visitNeedDays } from '@clinks/domain/visit-needs';
const minute = z.int().min(0).max(1439);
const date = z.iso.date();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const ensuredWeek = z.object({ created: z.number() });
export const tourQuery = z.object({ date });
export const availability = z.object({
	date,
	timeZone: z.string(),
	people: z.array(
		z.object({
			userId: z.uuid(),
			confirmed: z.boolean(),
			free: z.array(z.object({ start: z.number(), end: z.number() })),
		}),
	),
});
export const placement = z.object({
	visitId: z.uuid(),
	revision: z.int().positive(),
	userId: z.uuid(),
	minutes: minute,
	start: z.iso.datetime(),
	end: z.iso.datetime(),
	outside: z.boolean(),
});
export const dropCommand = z.object({ date, target: minute, expected: placement, confirmed: z.boolean().optional() });
export type DropCommand = z.infer<typeof dropCommand>;
const details = z.object({
	title: z.string().trim().min(1).max(200),
	notes: z.string().max(4000),
	service: z.enum(spitexServices).nullable(),
	startTime: clock,
	durationOnly: z.boolean().optional(),
	durationMinutes: z.int().min(1).max(1440),
	arrivalWindow: z.object({ from: clock, to: clock }).nullable(),
});
function validWindow(p: z.infer<typeof details>) {
	return (
		!p.arrivalWindow || (!p.durationOnly && p.arrivalWindow.from <= p.startTime && p.startTime <= p.arrivalWindow.to)
	);
}
const weekday = z.int().min(1).max(7);
const period = details
	.extend({
		startsOn: date,
		endsOn: date,
		weekdays: z.array(weekday).max(7),
		intervalDays: z.int().positive().max(32767).nullable(),
		intervalWeeks: z.int().positive().max(32767).nullable(),
		weeklyPlan: z
			.object({
				until: date.nullable(),
				overrides: z
					.array(z.object({ weekday, from: date, values: details.refine(validWindow).nullable() }))
					.optional(),
			})
			.nullable()
			.optional(),
	})
	.refine(
		(p) =>
			visitNeedDays(p).length > 0 &&
			validWindow(p) &&
			(!p.weeklyPlan ||
				(p.intervalDays === null &&
					p.endsOn === projectedEnd(p.startsOn, p.weeklyPlan.until) &&
					new Set(p.weekdays).size === p.weekdays.length)),
	);
const change = z.object({
	id: z.uuid(),
	revision: z.int().nonnegative(),
	single: z.boolean(),
	weekOnly: z.boolean().optional(),
	effectiveFrom: date.optional(),
	values: period.nullable(),
});
export const planCommand = z
	.object({ partyId: z.uuid(), from: date, changes: z.array(change).min(1).max(50), token: z.string().nullable() })
	.refine(
		(c) =>
			new Set(c.changes.map((x) => x.id)).size === c.changes.length &&
			c.changes.every(
				(x) =>
					(!x.effectiveFrom || x.effectiveFrom >= c.from) &&
					(!(x.single || x.weekOnly) || !x.values?.weeklyPlan) &&
					(!x.weekOnly || (!x.single && x.revision > 0)) &&
					(x.revision > 0 || (!x.single && x.values && z.uuidv7().safeParse(x.id).success)) &&
					(!x.values ||
						(x.values.startsOn >= (x.effectiveFrom ?? c.from) && (!x.single || x.values.startsOn === x.values.endsOn))),
			),
	);
export const planResult = z.object({
	created: z.number(),
	updated: z.number(),
	removed: z.number(),
	protected: z.number(),
	protectedVisits: z.array(
		z.object({ id: z.uuid(), start: z.string(), title: z.string(), assigneeId: z.uuid().nullable() }),
	),
	token: z.string(),
});
export type PlanCommand = z.infer<typeof planCommand>;
export type PlanResult = z.infer<typeof planResult>;
export type PlanChange = PlanCommand['changes'][number];
export type Treatment = z.infer<typeof period>;
