import { streetLine } from '@clinks/domain/address';
import type { Appointment, AppointmentStatus } from '@clinks/domain/appointments';
import { addDays, atTime, isoWeekday, minutesToTime } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import { type CareIndustry, demoActivity, pickService } from './care-services.ts';
import type { Party } from '@clinks/domain/party';
import type { CalendarDate, RecordMeta } from '@clinks/domain/records';
import type { User } from '@clinks/domain/tenancy';
import { type SeedContext, add, between, pick } from './context.ts';

export function appointment(context: SeedContext, input: Omit<Appointment, keyof RecordMeta>) {
	return add(context, 'appointments', input);
}

function visitStatus(context: SeedContext, past: boolean): AppointmentStatus {
	if (past) return context.random() < 0.05 ? 'cancelled' : 'done';
	return context.random() < 0.5 ? 'confirmed' : 'planned';
}

interface Workday {
	tenantId: TenantId;
	industry: CareIndustry;
	clients: readonly Party[];
	date: CalendarDate;
	offset: number;
}

function seedWorkerDay(context: SeedContext, day: Workday, worker: User) {
	const { tenantId, industry, clients, date, offset } = day;
	let minutes = 7 * 60 + 30 + between(context, 0, 3) * 15;
	const count = between(context, 3, 6);
	for (let index = 0; index < count && minutes <= 17 * 60; index++) {
		const client = pick(context, clients);
		const addr = context.addresses.get(client.id);
		const { service, duration } = pickService(context, industry);
		const time = minutesToTime(minutes);
		const start = atTime(date, time);
		const past = offset < 0 || (offset === 0 && minutes < context.now.getHours() * 60);
		const open = industry === 'spitex' && offset >= 0 && context.random() < 0.08;
		appointment(context, {
			tenantId,
			title: demoActivity(service, index),
			kind: industry,
			status: visitStatus(context, past),
			partyId: client.id,
			assigneeId: open ? null : worker.id,
			start,
			end: new Date(new Date(start).getTime() + duration * 60_000).toISOString(),
			location: industry === 'spitex' && addr ? `${streetLine(addr)}, ${addr.city}` : 'Behandlungsraum 1',
			notes: '',
			seriesId: null,
			service,
			arrivalWindow: industry === 'spitex' ? { from: time, to: minutesToTime(minutes + 30) } : null,
			billedInvoiceId: null,
		});
		minutes += duration + between(context, 1, 4) * 15;
	}
}

function teamMeeting(context: SeedContext, tenantId: TenantId, date: CalendarDate, owner: User) {
	appointment(context, {
		tenantId,
		title: 'Teamsitzung',
		kind: 'meeting',
		status: 'confirmed',
		partyId: null,
		assigneeId: owner.id,
		start: atTime(date, '12:15'),
		end: atTime(date, '13:00'),
		location: 'Sitzungszimmer',
		notes: 'Fallbesprechung und Wochenplanung',
		seriesId: null,
		service: null,
		arrivalWindow: null,
		billedInvoiceId: null,
	});
}

export function seedCalendar(
	context: SeedContext,
	tenantId: TenantId,
	industry: CareIndustry,
	staff: User[],
	clients: Party[],
) {
	const workers = staff.slice(1);
	for (let offset = -14; offset <= 21; offset++) {
		const date = addDays(context.today, offset);
		if (isoWeekday(date) > 5) continue;
		const day = { tenantId, industry, clients, date, offset };
		for (const worker of workers) seedWorkerDay(context, day, worker);
		if (offset % 7 === 1) teamMeeting(context, tenantId, date, staff[0]);
	}
}
