import { physioServices, type Appointment, type PhysioService } from '../calendar/appointments.ts';
import type { Rappen } from '../shared/records.ts';

const isPhysioService = (value: string): value is PhysioService =>
	(physioServices as readonly string[]).includes(value);

/** What a physio session costs by service, in Rappen (tariff points times the practice's point value). */
export const physioPrices = { general: 5328, complex: 8436, home: 3774, initial: 5328 } as const satisfies Record<
	PhysioService,
	Rappen
>;

/** Hourly rates for time billed by duration: Spitex at the care rate, everything else at the standard rate. */
export const hourlyRates = { spitex: 7680, other: 12000 } as const;

/** The invoice line an appointment becomes: a physio tariff, else its hours at the hourly rate. */
export function appointmentCharge(appointment: Pick<Appointment, 'kind' | 'service' | 'start' | 'end'>): {
	quantity: number;
	unitPrice: Rappen;
	physio: PhysioService | null;
} {
	if (appointment.kind === 'physio' && appointment.service && isPhysioService(appointment.service))
		return { quantity: 1, unitPrice: physioPrices[appointment.service], physio: appointment.service };
	const hours = (Date.parse(appointment.end) - Date.parse(appointment.start)) / 3_600_000;
	return {
		quantity: Math.round(hours * 100) / 100,
		unitPrice: appointment.kind === 'spitex' ? hourlyRates.spitex : hourlyRates.other,
		physio: null,
	};
}
