import { physioTariffs } from '@clinks/domain/physio';
import { z } from 'zod';
import { noteSchema, prescriptionSchema } from '../forms/clinical.ts';
import { date, id, text } from './fields.ts';

function note(kind: 'physio' | 'spitex') {
	return noteSchema.extend({
		kind: z.literal(kind),
		partyId: id,
		appointmentId: id.nullable(),
		date,
		authorId: id,
		subjective: text,
		objective: text,
		assessment: text,
		plan: text,
	});
}

export const clinicalSchemas = {
	prescriptions: prescriptionSchema.extend({
		partyId: id,
		tariff: z.enum(physioTariffs),
		issuedOn: date,
		validUntil: date,
	}),
	physio_notes: note('physio'),
	spitex_notes: note('spitex'),
	time_entries: z.object({
		userId: id,
		appointmentId: id.nullable(),
		date,
		minutes: z.int().positive(),
		description: text,
	}),
};
