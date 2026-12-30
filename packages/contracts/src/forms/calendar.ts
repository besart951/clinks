import { appointmentKinds, physioServices, spitexServices } from '@clinks/domain/appointments';
import { z } from 'zod';
import { required, uuid } from './fields.ts';

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);

export const appointmentSchema = z
	.object({
		title: required,
		start: z.iso.datetime(),
		end: z.iso.datetime(),
		kind: z.enum(appointmentKinds).optional(),
		status: z.enum(['planned', 'confirmed', 'done', 'cancelled']).optional(),
		partyId: uuid.nullish(),
		assigneeId: uuid.nullish(),
		durationOnly: z.boolean().optional(),
		preferredTimes: z.object({ start: z.iso.datetime(), end: z.iso.datetime() }).nullish(),
		seriesId: uuid.nullish(),
		service: z.enum([...spitexServices, ...physioServices]).nullish(),
		location: z.string().optional(),
		notes: z.string().optional(),
		billedInvoiceId: uuid.nullish(),
		remindedAt: z.iso.datetime().nullish(),
		arrivalWindow: z
			.object({ from: clockTime, to: clockTime })
			.refine((window) => window.from <= window.to)
			.nullish(),
	})
	.loose()
	.refine((value) => new Date(value.end) > new Date(value.start), {
		path: ['end'],
		message: 'error.ws.end_before_start',
	});
