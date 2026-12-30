import { demoContractFiles } from './contract-files.ts';
import { remotePublicBooking, type PublicBookingRepository } from '../data/booking/public.ts';
import type { PublicLanguage } from '../data/public-language.ts';
import { browserStorage, StoragePreferences } from '../platform/web-storage.ts';

export async function publicBookingRepository(lang: PublicLanguage): Promise<PublicBookingRepository> {
	const origin = import.meta.env.VITE_API_URL as string | undefined;
	if (origin) return remotePublicBooking(origin, lang);
	const [{ demoPublicBooking }, { DemoBookingStore }, { publicDemoView }] = await Promise.all([
		import('../demo/booking/public.ts'),
		import('../demo/booking/state.ts'),
		import('../demo/media/catalog-store.ts'),
	]);
	const storage = browserStorage();
	const db = new StoragePreferences(storage);
	// Read a fresh workspace snapshot for each write, only after the visitor has chosen a slot.
	async function workspace() {
		const { publicDatabase } = await import('../demo/public-database.ts');
		return publicDatabase(storage, lang.t);
	}
	return demoPublicBooking(lang, {
		db,
		store: new DemoBookingStore(storage),
		now: Date.now,
		baseUrl: location.href,
		hasCatalog: (tenant) => !!publicDemoView(db, tenant, 'physio'),
		recordDemoPatient: async (...args) =>
			(await import('../demo/booking/patient.ts')).recordDemoPatient(
				await workspace(),
				...args,
				lang.t('ui.ws.booking.source_label'),
			),
		applyDemoVisits: async (...args) =>
			(await import('../demo/booking/patient-visits.ts')).applyDemoVisits(await workspace(), ...args),
		issueBookingAgreement: async (input) =>
			(await import('../demo/booking/agreement.ts')).issueBookingAgreement(
				{ storage, files: demoContractFiles() },
				input,
			),
	});
}
