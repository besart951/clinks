import type { AppointmentId, PartyId } from '@clinks/domain/ids';
import { appointmentKinds, appointmentStatuses, type Appointment } from '@clinks/domain/appointments';
import { z } from 'zod';

export type MailedAppointment = Pick<
	Appointment,
	'id' | 'kind' | 'status' | 'start' | 'arrivalWindow' | 'partyId' | 'bookingSource' | 'bookingApprovalStatus'
> & {
	remindedAt?: string | null;
};
/** A mailed appointment from its row: kind and status are text columns, so only known values pass. */
export function mailedAppointment(row: {
	id: string;
	kind: string;
	status: string;
	start: Date;
	arrivalWindow: Appointment['arrivalWindow'];
	partyId: string | null;
	remindedAt: Date | null;
	published: boolean;
	bookingSource: Appointment['bookingSource'];
	bookingApprovalStatus: NonNullable<Appointment['bookingApprovalStatus']> | null;
}): MailedAppointment & { published: boolean } {
	const kind = appointmentKinds.find((entry) => entry === row.kind);
	const status = appointmentStatuses.find((entry) => entry === row.status);
	if (!kind || !status) throw new Error(`Unknown appointment kind or status «${row.kind}/${row.status}»`);
	return {
		...row,
		id: row.id as AppointmentId,
		partyId: row.partyId as PartyId | null,
		kind,
		status,
		start: row.start.toISOString(),
		remindedAt: row.remindedAt?.toISOString() ?? null,
		// The column is null where the domain leaves the field out.
		bookingApprovalStatus: row.bookingApprovalStatus ?? undefined,
	};
}

/** The fields mail cares about, read from a synced appointment: unknown values never reach the mail. */
const mailedFields = z.object({
	kind: z.enum(appointmentKinds),
	status: z.enum(appointmentStatuses),
	start: z.string(),
	arrivalWindow: z
		.object({ from: z.string(), to: z.string() })
		.nullish()
		.transform((window) => window ?? null),
	partyId: z
		.string()
		.nullish()
		.transform((partyId) => (partyId ?? null) as PartyId | null),
	remindedAt: z.string().nullish(),
	bookingSource: z
		.enum(['online', 'internal'])
		.nullish()
		.transform((source) => source ?? undefined),
	bookingApprovalStatus: z
		.enum(['pending', 'approved', 'declined'])
		.nullish()
		.transform((status) => status ?? undefined),
});

/** A mailed appointment from the fields a sync write stored. */
export function mailedFromFields(id: string, fields: Record<string, unknown>): MailedAppointment {
	return { ...mailedFields.parse(fields), id: id as AppointmentId };
}
