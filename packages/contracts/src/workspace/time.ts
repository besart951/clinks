import { swissCantons } from '@clinks/domain/swiss-holidays';
import { workBlockKinds, workDayKinds, workExtraKinds, workWeekStatuses } from '@clinks/domain/work-time';
import { z } from 'zod';
import { vacationRow } from '../vacations.ts';
import { date, id, text, timestamp } from './fields.ts';

export const workTimeSchemas = {
	work_time_blocks: z
		.object({
			userId: id,
			date,
			startsAt: timestamp,
			endsAt: timestamp.nullable(),
			kind: z.enum(workBlockKinds),
			note: text.max(200),
			startLat: z.number().min(-90).max(90).nullish(),
			startLng: z.number().min(-180).max(180).nullish(),
			startAccuracyM: z.int().min(0).max(100_000).nullish(),
			endLat: z.number().min(-90).max(90).nullish(),
			endLng: z.number().min(-180).max(180).nullish(),
			endAccuracyM: z.int().min(0).max(100_000).nullish(),
		})
		.refine((b) => b.endsAt === null || Date.parse(b.endsAt) >= Date.parse(b.startsAt), {
			error: 'error.validation',
			path: ['endsAt'],
		})
		.refine((b) => (b.startLat == null) === (b.startLng == null), {
			error: 'error.validation',
			path: ['startLat'],
		})
		.refine((b) => (b.endLat == null) === (b.endLng == null), {
			error: 'error.validation',
			path: ['endLat'],
		})
		.refine((b) => b.startAccuracyM == null || b.startLat != null, {
			error: 'error.validation',
			path: ['startAccuracyM'],
		})
		.refine((b) => b.endAccuracyM == null || b.endLat != null, {
			error: 'error.validation',
			path: ['endAccuracyM'],
		}),
	work_time_days: z.object({
		userId: id,
		date,
		kind: z.enum(workDayKinds),
		half: z.boolean(),
		note: text.max(500),
		extras: z
			.array(
				z.object({
					id: z.string().max(64),
					kind: z.enum(workExtraKinds),
					label: text.trim().min(1).max(120),
					amount: z.int().min(0).max(10_000_000),
				}),
			)
			.max(30),
	}),
	work_time_weeks: z.object({
		userId: id,
		weekStart: date,
		status: z.enum(workWeekStatuses),
		decidedBy: id.nullable(),
		decidedAt: timestamp.nullable(),
	}),
	employee_target_times: z.object({
		userId: id,
		validFrom: date,
		weeklyTargetMinutes: z.int().min(1).max(3600),
	}),
	vacation_requests: vacationRow,
	work_time_accounts: z
		.object({
			employedFrom: date.nullish(),
			employedUntil: date.nullish(),
			userId: id,
			year: z.int().min(2000).max(2100),
			vacationTenths: z.int().min(0).max(3650),
			carryoverVacationTenths: z.int().min(-3650).max(3650),
			carryoverMinutes: z.int().min(-100_000).max(100_000),
			startsOn: date.nullable(),
			canton: z.enum(swissCantons).nullable(),
		})
		.refine((a) => !a.employedFrom || !a.employedUntil || a.employedFrom <= a.employedUntil),
};
