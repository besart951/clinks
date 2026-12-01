import type { PublicBooking, ManageBooking, ConfirmedBooking, HoldInput } from '@clinks/contracts/booking';
import type { PublicBookingState, PublicTimeSlot, SeriesSuggestion } from '@clinks/domain/booking';
type Slot = Pick<PublicTimeSlot, 'startsAt' | 'assigneeId'>;
export interface PublicBookingRepository {
	details(key: string): Promise<PublicBooking>;
	month(key: string, typeId: string, month: string, assigneeId?: string): Promise<PublicBookingState>;
	series(
		key: string,
		input: { typeId: string; first: Slot; rhythm: 'weekly' | 'biweekly'; count: number },
	): Promise<SeriesSuggestion[]>;
	hold(key: string, input: HoldInput): Promise<{ holdId: string; expiresAt: string }>;
	resend(key: string, id: string): Promise<void>;
	confirm(key: string, id: string, code: string): Promise<ConfirmedBooking>;
	manage(token: string): Promise<ManageBooking>;
	cancel(token: string, appointmentId?: string): Promise<void>;
	reschedule(token: string, appointmentId: string, slot: Slot): Promise<void>;
}
export class BookingRequestError {
	constructor(
		readonly status: number,
		readonly message: string,
	) {}
}
export type PublicLanguage = { t: (key: string) => string; locale: () => string };
export function remotePublicBooking(origin: string, lang: PublicLanguage): PublicBookingRepository {
	async function request<T>(path: string, body?: unknown): Promise<T> {
		const response = await fetch(origin.replace(/\/$/, '') + '/public/booking/' + path, {
			credentials: 'omit',
			cache: 'no-store',
			referrerPolicy: 'no-referrer',
			method: body === undefined ? 'GET' : 'POST',
			headers: {
				'Accept-Language': lang.locale(),
				...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		if (!response.ok) {
			const error = await response.json().catch(() => null);
			throw new BookingRequestError(
				response.status,
				error?.error?.message ?? error?.message ?? lang.t('error.ws.unavailable'),
			);
		}
		const text = await response.text();
		return text ? (JSON.parse(text) as T) : (undefined as T);
	}
	const part = encodeURIComponent;
	return {
		details: (key) => request(part(key)),
		month: (key, typeId, month, assigneeId) =>
			request(
				part(key) + '/availability?' + new URLSearchParams({ typeId, month, ...(assigneeId ? { assigneeId } : {}) }),
			),
		series: (key, input) => request(part(key) + '/series-preview', input),
		hold: (key, input) => request(part(key) + '/holds', input),
		resend: (key, id) => request(part(key) + '/holds/' + part(id) + '/resend', {}),
		confirm: (key, id, code) => request(part(key) + '/holds/' + part(id) + '/confirm', { code }),
		manage: (token) => request('manage/' + part(token)),
		cancel: (token, appointmentId) =>
			request('manage/' + part(token) + '/cancel', appointmentId ? { appointmentId } : {}),
		reschedule: (token, appointmentId, slot) =>
			request('manage/' + part(token) + '/reschedule', { appointmentId, slot }),
	};
}
export async function publicBookingRepository(lang: PublicLanguage): Promise<PublicBookingRepository> {
	const origin = import.meta.env.VITE_API_URL as string | undefined;
	if (origin) return remotePublicBooking(origin, lang);
	return (await import('./public-booking-demo.ts')).demoPublicBooking(lang);
}
