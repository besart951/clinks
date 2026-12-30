import type { PublicBookingRepository } from '../../data/booking/public.ts';
import type { PublicLanguage } from '../../data/public-language.ts';
import { bookingContext, type BookingSource } from './public-state.ts';
import { catalogOperations } from './public-catalog.ts';
import { holdOperations } from './public-hold.ts';
import { manageOperations } from './public-manage.ts';
import type { ConfirmationActions, ApplyVisits } from './booking-actions.ts';
import { confirmOperations } from './public-confirm.ts';

type Dependencies = BookingSource &
	ConfirmationActions & {
		baseUrl: string;
		hasCatalog: (tenant: string) => boolean;
		applyDemoVisits: ApplyVisits;
	};

export function demoPublicBooking(lang: PublicLanguage, source: Dependencies): PublicBookingRepository {
	const ctx = bookingContext(lang, source);
	const holds = holdOperations(ctx);
	const confirmation = confirmOperations(ctx, source.baseUrl, source);
	const management = manageOperations(ctx, source.applyDemoVisits);
	// Each command commits its local snapshot before another writes to it, even on a repeated click.
	let pending = Promise.resolve();
	function write<T>(action: () => Promise<T>) {
		const next = pending.then(action);
		pending = next.then(
			() => undefined,
			() => undefined,
		);
		return next;
	}
	return {
		...catalogOperations(ctx, source.baseUrl, source.hasCatalog),
		manage: management.manage,
		hold: (key, input) => write(() => holds.hold(key, input)),
		resend: (key, id) => write(() => holds.resend(key, id)),
		confirm: (key, id, code) => write(() => confirmation.confirm(key, id, code)),
		reschedule: (token, id, slot) => write(() => management.reschedule(token, id, slot)),
		cancel: (token, id) => write(() => management.cancel(token, id)),
	};
}
