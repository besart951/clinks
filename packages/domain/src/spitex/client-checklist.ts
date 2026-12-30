import type { Appointment } from '../calendar/appointments.ts';
import { spitexServices } from '../calendar/appointments.ts';
import type { Contactable } from '../contacts/party-contactable.ts';
import type { PartyId } from '../shared/ids.ts';
import type { CalendarDate } from '../shared/records.ts';
import { calendarDatesIn } from '../shared/zoned-day.ts';
import { klvCategoryOf, orderOn, type OrderPeriod } from './care-services.ts';
import { clientInsurance, type InsuranceField } from './client-insurance.ts';

type Visit = Pick<Appointment, 'partyId' | 'kind' | 'service' | 'start' | 'status'>;
interface CareReview {
	partyId: PartyId;
	visits: readonly Visit[];
	orders: readonly OrderPeriod[];
	today: CalendarDate;
	zone: string;
}

/** Check the visit day in the organisation's calendar. Past visits, cancellations and
 * non-nursing support don't create a new order requirement. */
function firstGap(care: CareReview) {
	const dayOf = calendarDatesIn(care.zone);
	const dates = new Set<CalendarDate>();
	for (const visit of care.visits) {
		if (visit.partyId !== care.partyId || visit.kind !== 'spitex' || visit.status === 'cancelled') continue;
		const service = spitexServices.find((value) => value === visit.service);
		if (!service || !klvCategoryOf(service)) continue;
		const day = dayOf(visit.start);
		if (day >= care.today) dates.add(day);
	}
	if (!dates.size) return undefined;
	for (const day of [...dates].sort()) if (!orderOn(care.orders, care.partyId, day)) return day;
	return null;
}

type Master = Pick<Contactable, 'phone' | 'mobile' | 'email' | 'address'> & {
	name: string;
	/** Undefined for an organisation, null for a missing date on a person. */
	birthday?: CalendarDate | null;
};
export type FileField = InsuranceField | 'name' | 'birthday' | 'contact' | 'address' | 'order';
interface FileCheck {
	key: FileField;
	complete: boolean;
	day?: CalendarDate;
}

export function fileChecks(input: {
	master?: Master;
	insurance?: { facet: Parameters<typeof clientInsurance>[0]; insurerKnown: boolean | null };
	care?: CareReview;
}) {
	const { master, insurance, care } = input;
	const checks: FileCheck[] = [];
	if (master) {
		const { address } = master;
		checks.push({ key: 'name', complete: !!master.name.trim() });
		if (master.birthday !== undefined) checks.push({ key: 'birthday', complete: !!master.birthday?.trim() });
		checks.push(
			{ key: 'contact', complete: [master.phone, master.mobile, master.email].some((v) => !!v?.trim()) },
			{ key: 'address', complete: !!(address?.street.trim() && address.zip.trim() && address.city.trim()) },
		);
	}
	if (insurance) checks.push(...clientInsurance(insurance.facet, insurance.insurerKnown));
	if (care) {
		const gap = firstGap(care);
		if (gap !== undefined) checks.push({ key: 'order', complete: gap === null, day: gap ?? undefined });
	}
	const missing = checks.filter((check) => !check.complete);
	return { missing, done: checks.length - missing.length, total: checks.length };
}
