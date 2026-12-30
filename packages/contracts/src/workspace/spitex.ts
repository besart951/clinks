import { spitexServices } from '@clinks/domain/appointments';
import {
	careGoalStatuses,
	medicationHandlings,
	vitalFields,
	vitalScales,
	type VitalField,
} from '@clinks/domain/care-record';
import { klvCategories } from '@clinks/domain/care-services';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import { z } from 'zod';
import { date, id, text, timestamp } from './fields.ts';

function vitalValue(field: VitalField) {
	const { min, max } = vitalScales[field];
	return z.int().min(min).max(max).nullable();
}

export const careSchemas = {
	care_orders: z
		.object({
			partyId: id,
			doctor: text.trim().max(200),
			referrerPartyId: id.nullable(),
			diagnoses: text.max(2000),
			validFrom: date,
			validUntil: date,
			assessedOn: date.nullable(),
			items: z
				.array(
					z.object({
						id: z.string().max(64),
						category: z.enum(klvCategories),
						activity: text.trim().min(1).max(200),
						minutesPerMonth: z.int().min(1).max(20_000),
					}),
				)
				.max(40),
		})
		.refine((o) => o.validUntil >= o.validFrom, { error: 'error.validation', path: ['validUntil'] }),
	visit_services: z.object({
		appointmentId: id,
		partyId: id,
		userId: id,
		category: z.enum(klvCategories),
		activity: text.trim().min(1).max(200),
		minutes: z.int().min(1).max(600),
		outsideOrder: z.boolean(),
	}),
	care_months: z.object({
		partyId: id,
		month: date.refine((value) => value.endsWith('-01'), { error: 'error.validation' }),
		reason: text.max(2000),
		releasedBy: id.nullable(),
		releasedAt: timestamp.nullable(),
	}),
	care_goals: z.object({
		partyId: id,
		title: text.trim().min(1).max(200),
		measures: text.max(2000),
		status: z.enum(careGoalStatuses),
		note: text.max(2000),
	}),
	medications: z
		.object({
			partyId: id,
			name: text.trim().min(1).max(200),
			form: text.max(100),
			doseMorning: text.max(40),
			doseNoon: text.max(40),
			doseEvening: text.max(40),
			doseNight: text.max(40),
			asNeeded: text.max(200),
			handling: z.enum(medicationHandlings),
			prescribedBy: text.max(200),
			validFrom: date,
			stoppedOn: date.nullable(),
		})
		.refine((m) => m.stoppedOn === null || m.stoppedOn >= m.validFrom, {
			error: 'error.validation',
			path: ['stoppedOn'],
		}),
	vital_limits: z.object({
		partyId: id,
		limits: z.partialRecord(
			z.enum(vitalFields),
			z.object({ min: z.int().nonnegative().optional(), max: z.int().nonnegative().optional() }),
		),
	}),
	vital_signs: z
		.object({
			partyId: id,
			appointmentId: id.nullable(),
			measuredAt: timestamp,
			measuredBy: id,
			systolic: vitalValue('systolic'),
			diastolic: vitalValue('diastolic'),
			pulse: vitalValue('pulse'),
			weightGrams: vitalValue('weightGrams'),
			temperatureTenths: vitalValue('temperatureTenths'),
			glucoseTenths: vitalValue('glucoseTenths'),
			spo2: vitalValue('spo2').default(null),
			note: text.max(2000),
		})
		.refine((v) => vitalFields.some((field) => v[field] != null), { error: 'error.validation', path: ['systolic'] }),
	wounds: z.object({
		partyId: id,
		location: text.trim().min(1).max(200),
		kind: text.max(200),
		since: date.nullable(),
		healedOn: date.nullable(),
	}),
	wound_entries: z.object({
		woundId: id,
		partyId: id,
		appointmentId: id.nullable(),
		recordedAt: timestamp,
		recordedBy: id,
		lengthMm: z.int().min(0).max(1000).nullable(),
		widthMm: z.int().min(0).max(1000).nullable(),
		condition: text.max(2000),
		material: text.max(500),
		changeEveryDays: z.int().min(1).max(30).nullable(),
		photoDocumentId: id.nullable(),
	}),
};
export const visitPlanSchemas = {
	spitex_visit_needs: z
		.object({
			service: z.enum(spitexServices).nullish(),
			durationOnly: z.boolean().optional(),
			retired: z.boolean().optional(),
			partyId: id,
			title: text.trim().min(1).max(200),
			notes: text.max(4000),
			startsOn: date,
			endsOn: date,
			weekdays: z.array(z.int().min(1).max(7)).max(7),
			intervalDays: z.int().positive().nullish(),
			intervalWeeks: z.int().positive().nullish(),
			startTime: text.regex(/^([01]\d|2[0-3]):[0-5]\d$/),
			durationMinutes: z.int().min(1).max(1440),
			arrivalWindow: z
				.object({ from: text.regex(/^([01]\d|2[0-3]):[0-5]\d$/), to: text.regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
				.nullish(),
		})
		.refine(
			(v) =>
				visitNeedDays(v).length > 0 &&
				(!v.arrivalWindow || (v.arrivalWindow.from <= v.startTime && v.startTime <= v.arrivalWindow.to)),
		),
	spitex_week_releases: z.object({
		weekStart: date.refine((value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1, { error: 'error.validation' }),
		releasedBy: id,
	}),
};
