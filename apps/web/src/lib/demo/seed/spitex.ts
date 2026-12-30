import type { SpitexService } from '@clinks/domain/appointments';
import { klvCategoryOf, type CareOrderItem, type KlvCategory } from '@clinks/domain/care-services';
import { addDays, addMonths, atTime, startOfMonth } from '@clinks/domain/dates';
import { type TenantId } from '@clinks/domain/ids';
import type { Party } from '@clinks/domain/party';
import type { User } from '@clinks/domain/tenancy';
import { spitexDurations } from './care-services.ts';
import { add, between, pick, type SeedContext } from './context.ts';

export function seedSpitex(context: SeedContext, tenantId: TenantId, staff: User[], clients: Party[]) {
	for (const client of clients.slice(0, 14)) {
		add(context, 'notes', {
			tenantId,
			kind: 'spitex',
			partyId: client.id,
			appointmentId: null,
			date: addDays(context.today, -between(context, 0, 6)),
			authorId: pick(context, staff.slice(1)).id,
			subjective: 'Fühlt sich wohl, hat gut geschlafen.',
			objective: `Blutdruck ${between(context, 115, 150)}/${between(context, 70, 95)}, Gewicht stabil.`,
			assessment: 'Allgemeinzustand stabil.',
			plan: 'Einsätze wie geplant weiterführen.',
		});
	}
	for (let offset = -7; offset < 0; offset++) {
		for (const worker of staff.slice(1)) {
			add(context, 'timeEntries', {
				tenantId,
				userId: worker.id,
				appointmentId: null,
				date: addDays(context.today, offset),
				minutes: between(context, 300, 510),
				description: 'Einsätze und Wegzeit',
			});
		}
	}
}

/**
 * Working time of the last two weeks for everyone: a morning, a break and an afternoon per weekday. The signed-in
 * person's Thursday break is too short, and today runs since lunch; colleagues have handed in last week.
 */
const careActivities = {
	a: ['Bedarfsabklärung', 'Beratung Angehörige'],
	b: ['Medikamente richten', 'Blutdruck messen', 'Wundversorgung', 'Kompressionsstrümpfe'],
	c: ['Körperpflege', 'An- und Auskleiden', 'Mobilisation'],
} as const satisfies Record<KlvCategory, readonly string[]>;
export const careDoctors = [
	'Dr. med. Anna Brunner',
	'Dr. med. Peter Kaufmann',
	'Dr. med. Sandra Hofer',
	'Dr. med. Urs Zbinden',
];

/**
 * Orders for most clients, sized on their visits of this month, and the services the staff recorded on the visits
 * done so far: a few over the order, so the month needs a reason. Last month is closed for the first clients.
 */
export function seedCare(context: SeedContext, tenantId: TenantId, clients: Party[], planner: User['id']) {
	const month = startOfMonth(context.today);
	const visits = context.snapshot.appointments.filter(
		(row) => row.tenantId === tenantId && row.kind === 'spitex' && row.status !== 'cancelled' && row.partyId,
	);
	// The last client has no order yet, so the month shows what that looks like.
	clients.slice(0, -1).forEach((client, index) => {
		const own = visits.filter((visit) => visit.partyId === client.id);
		const planned = new Map<KlvCategory, number>();
		for (const visit of own.filter((visit) => visit.start.slice(0, 7) === month.slice(0, 7))) {
			const category = visit.service && klvCategoryOf(visit.service as SpitexService);
			if (category)
				planned.set(category, (planned.get(category) ?? 0) + spitexDurations[visit.service as SpitexService]);
		}
		// Every fourth client was given more than ordered.
		const factor = index % 4 === 1 ? 0.8 : 1.1;
		const items: CareOrderItem[] = [...planned].map(([category, minutes], position) => ({
			id: `item-${position}`,
			category,
			activity: careActivities[category][index % careActivities[category].length],
			minutesPerMonth: Math.max(30, Math.round((minutes * factor) / 15) * 15),
		}));
		add(context, 'careOrders', {
			tenantId,
			partyId: client.id,
			doctor: careDoctors[index % careDoctors.length],
			referrerPartyId: null,
			diagnoses: ['Herzinsuffizienz', 'Diabetes mellitus Typ 2', 'St. n. Hüft-TEP', 'Demenz leicht'][index % 4],
			validFrom: addMonths(month, -2),
			validUntil: addDays(addMonths(month, index % 5 === 0 ? 1 : 4), -1),
			assessedOn: addMonths(month, -2),
			items,
		});
		for (const visit of own.filter((visit) => visit.status === 'done' && visit.assigneeId)) {
			const category = visit.service && klvCategoryOf(visit.service as SpitexService);
			if (!category) continue;
			const minutes = spitexDurations[visit.service as SpitexService] + (index % 4 === 1 ? 5 : 0);
			// What the order lists for the category, else recorded as outside it.
			const item = items.find((entry) => entry.category === category);
			add(context, 'visitServices', {
				tenantId,
				appointmentId: visit.id,
				partyId: client.id,
				userId: visit.assigneeId!,
				category,
				activity: item?.activity ?? careActivities[category][0],
				minutes,
				outsideOrder: !item,
			});
		}
		if (index < 4)
			add(context, 'careMonths', {
				tenantId,
				partyId: client.id,
				month: addMonths(month, -1),
				reason: '',
				releasedBy: planner,
				releasedAt: atTime(month, '09:00'),
			});
	});
}
