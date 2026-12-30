import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { Database } from '@clinks/db/schema';
import type { Selectable } from 'kysely';
import { pickLocale } from '../../i18n.ts';
import type { WithConfig } from '../context.ts';
import { selfServiceStatus } from '@clinks/domain/booking-reservations';
import type { Sender } from '../mail/senders.ts';

export type Visit = Selectable<Database['appointments']>;
export type Decision = 'confirmed' | 'pending' | 'cancelled' | 'declined' | 'rescheduled';

export type BookingOutcome = {
	tenantId: string;
	visits: Visit[];
	event: Decision;
	email: string;
	link: string;
	contract?: string | null;
	note?: string;
};
export type Notice = { sender: Sender | null; subject: string; locale: ReturnType<typeof pickLocale> };

export function visitSummary(row: Visit, cutoffHours: number, now: Date) {
	const startsAt = row.startsAt.toISOString();
	const visit = {
		appointmentId: row.id,
		startsAt,
		endsAt: row.endsAt.toISOString(),
		assigneeId: row.assigneeId,
		status: row.status,
	};
	return { ...visit, ...selfServiceStatus(visit, cutoffHours, +now) };
}
export function publicBookingLink(
	services: WithConfig<'WEB_ORIGIN'>,
	config: { slug: string | null; publicToken: string },
) {
	return webLink(services.config.WEB_ORIGIN, publicRoutes.booking(config.slug ?? config.publicToken));
}
