import { vacationRow } from './vacations.ts';
import { spitexServices } from '@clinks/domain/appointments';
import { klvCategories } from '@clinks/domain/care-services';
import { careGoalStatuses, medicationHandlings, vitalFields } from '@clinks/domain/care-record';
import { swissCantons } from '@clinks/domain/swiss-holidays';
import { partyRoles } from '@clinks/domain/party-roles';
import { labelColors } from '@clinks/domain/contact-labels';
import { partyLinkKinds } from '@clinks/domain/party-links';
import { clientStatuses } from '@clinks/domain/client-status';
import { visitNeedDays } from '@clinks/domain/visit-needs';
import { workBlockKinds, workDayKinds, workExtraKinds, workWeekStatuses } from '@clinks/domain/work-time';
import { z } from 'zod';
import { expenseCategories, invoiceStatuses } from '@clinks/domain/invoices';
import { campaignStatuses, mailFolders } from '@clinks/domain/mail';
import { physioTariffs } from '@clinks/domain/physio';
import { taskStatuses } from '@clinks/domain/tasks';
import {
	appointmentSchema,
	campaignSchema,
	clientFacetSchema,
	commentSchema,
	employeeFacetSchema,
	expenseSchema,
	financeFacetSchema,
	folderSchema,
	invoiceSchema,
	mailSchema,
	noteSchema,
	organizationProfileSchema,
	partyAddressSchema,
	partyContactPointSchema,
	partyEmploymentSchema,
	partySchema,
	patientFacetSchema,
	personProfileSchema,
	prescriptionSchema,
	referrerFacetSchema,
	taskSchema,
	templateSchema,
} from './schemas.ts';

const id = z.uuid();
const ids = z.array(id);
const text = z.string();
const count = z.int().nonnegative();
const date = z.iso.date();
const timestamp = z.iso.datetime({ offset: true });
const attachment = z.object({ kind: z.enum(['party', 'task', 'invoice', 'expense']), id });
export const maxDocumentBytes = 1_000_000;

function comment(kind: 'party' | 'invoice' | 'task') {
	return commentSchema.extend({ target: z.object({ kind: z.literal(kind), id }), authorId: id, mentions: ids });
}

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

/** Full records persisted by the workspace repositories, including fields outside the edit forms. */
export const workspaceSchemas = {
	parties: partySchema,
	party_people: personProfileSchema,
	party_organizations: organizationProfileSchema,
	party_employments: partyEmploymentSchema,
	party_contact_points: partyContactPointSchema,
	party_addresses: partyAddressSchema,
	appointments: appointmentSchema,
	folders: folderSchema.extend({ parentId: id.nullable() }),
	documents: z.object({
		name: text.min(1),
		folderId: id.nullable(),
		mimeType: text,
		size: count.max(maxDocumentBytes),
		dataUrl: z.union([
			text.startsWith('data:').max(4 * Math.ceil(maxDocumentBytes / 3) + 256),
			text.regex(/^version:[0-9a-f-]{36}$/u),
		]),
		targets: z.array(attachment),
		uploadedBy: id,
	}),
	invoices: invoiceSchema.extend({
		number: text,
		kind: z.enum(['invoice', 'credit_note']),
		partyId: id,
		issueDate: date,
		dueDate: date,
		status: z.enum(invoiceStatuses),
		payments: z.array(z.object({ date, amount: z.int().positive(), entryId: id.optional() })),
		// Set by the server when it sends a reminder; clients do not send them (sync ignores them on upload).
		reminderLevel: count.optional(),
		reminders: z
			.array(z.object({ level: count, date, dueDate: date, fee: count, documentId: id.nullable() }))
			.optional(),
		notes: text,
		appointmentIds: ids,
	}),
	expenses: expenseSchema.extend({
		date,
		supplier: text,
		category: z.enum(expenseCategories),
		receiptId: id.nullable(),
		status: z.enum(['open', 'booked']),
	}),
	tasks: taskSchema.extend({
		description: text,
		status: z.enum(taskStatuses),
		priority: z.enum(['low', 'medium', 'high', 'urgent']),
		assigneeIds: ids,
		dueDate: date.nullable(),
		labels: z.array(text),
		order: z.int(),
		partyId: id.nullable(),
		checklist: z.array(z.object({ text, done: z.boolean() })),
	}),
	contact_comments: comment('party'),
	task_comments: comment('task'),
	invoice_comments: comment('invoice'),
	mails: mailSchema.safeExtend({
		folder: z.enum(mailFolders),
		from: text,
		fromName: text,
		body: text,
		sentAt: timestamp,
		read: z.boolean(),
		starred: z.boolean(),
		partyId: id.nullable(),
		// Set by the server; clients do not send them (sync ignores them on upload).
		messageId: text.nullable().optional(),
		delivery: z.enum(['queued', 'sent', 'bounced', 'failed', 'suppressed']).nullable().optional(),
	}),
	templates: templateSchema.extend({ body: text }),
	campaigns: campaignSchema.extend({
		subject: text,
		previewText: text,
		body: text,
		audienceLabels: z.array(id).max(20),
		// Set by the server (POST /mail/campaigns/{id}/…); sync ignores them on upload.
		status: z.enum(campaignStatuses).optional(),
		scheduledAt: timestamp.nullable().optional(),
		sentAt: timestamp.nullable().optional(),
		approvedBy: id.nullable().optional(),
		submittedBy: id.nullable().optional(),
		stats: z.object({ recipients: count, sent: count, bounced: count, unsubscribes: count }).optional(),
	}),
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
	work_time_blocks: z
		.object({
			userId: id,
			date,
			startsAt: timestamp,
			endsAt: timestamp.nullable(),
			kind: z.enum(workBlockKinds),
			note: text.max(200),
		})
		.refine((b) => b.endsAt === null || Date.parse(b.endsAt) >= Date.parse(b.startsAt), {
			error: 'error.validation',
			path: ['endsAt'],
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
			systolic: z.int().min(40).max(300).nullable(),
			diastolic: z.int().min(20).max(200).nullable(),
			pulse: z.int().min(20).max(250).nullable(),
			weightGrams: z.int().min(1000).max(400_000).nullable(),
			temperatureTenths: z.int().min(300).max(450).nullable(),
			glucoseTenths: z.int().min(5).max(500).nullable(),
			spo2: z.int().min(1).max(100).nullable().default(null),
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
	party_roles: z
		.object({ partyId: id, role: z.enum(partyRoles), status: z.enum(clientStatuses).nullable().optional() })
		.refine((entry) => !entry.status || entry.role === 'client', { error: 'error.validation', path: ['status'] }),
	client_facets: clientFacetSchema,
	patient_facets: patientFacetSchema,
	employee_facets: employeeFacetSchema,
	physio_tariff_settings: z.object({
		canton: z.enum(swissCantons).nullable(),
		gln: z.string().regex(/^(\d{13})?$/, { error: 'error.ws.physio.gln_invalid' }),
		zsr: z.string().max(20),
		pointValues: z
			.array(z.object({ canton: z.enum(swissCantons), value: z.int().min(100).max(10_000), validFrom: date }))
			.max(100),
	}),
	finance_facets: financeFacetSchema,
	referrer_facets: referrerFacetSchema,
	party_links: z
		.object({
			partyId: id,
			linkedPartyId: id,
			kind: z.enum(partyLinkKinds),
			role: z.enum(partyRoles).nullable(),
			note: text.max(200),
		})
		.refine((link) => link.partyId !== link.linkedPartyId, { error: 'error.validation', path: ['linkedPartyId'] }),
	contact_label_groups: z.object({
		name: text.trim().min(1).max(60),
		multiple: z.boolean(),
		role: z.enum(partyRoles).nullable(),
		position: count,
		archived: z.boolean(),
	}),
	contact_labels: z.object({
		groupId: id,
		name: text.trim().min(1).max(60),
		color: z.enum(labelColors),
		role: z.enum(partyRoles).nullable().optional(),
		position: count,
		archived: z.boolean(),
	}),
	spitex_week_releases: z.object({
		weekStart: date.refine((value) => new Date(`${value}T00:00:00Z`).getUTCDay() === 1, { error: 'error.validation' }),
		releasedBy: id,
	}),
	notifications: z.object({
		userId: id,
		kind: z.enum(['mention', 'assignment', 'invoice', 'appointment', 'plan', 'system']),
		message: z.object({ key: text.startsWith('ui.ws.notification.'), params: z.record(text, text) }),
		href: text.regex(/^\/(?![/\\])/),
		read: z.boolean(),
	}),
};
