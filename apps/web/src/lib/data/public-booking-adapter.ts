import { remotePublicBooking, type PublicLanguage, type PublicBookingRepository } from './public-booking.ts';
export async function publicBookingRepository(lang: PublicLanguage): Promise<PublicBookingRepository> {
	const origin = import.meta.env.VITE_API_URL as string | undefined;
	if (origin) return remotePublicBooking(origin, lang);
	return (await import('./public-booking-demo.ts')).demoPublicBooking(lang);
}
