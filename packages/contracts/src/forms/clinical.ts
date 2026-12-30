import { z } from 'zod';
import { calendarDate, required } from './fields.ts';

export const prescriptionSchema = z
	.object({
		doctor: required,
		diagnosis: required,
		sessionsPrescribed: z
			.number()
			.int()
			.min(1, { error: 'error.ws.positive_number' })
			.max(36, { error: 'error.ws.too_many_sessions' }),
		issuedOn: calendarDate,
		validUntil: calendarDate,
	})
	.loose();

export const noteSchema = z.object({ date: calendarDate }).loose();
