import type { BookingSettingsView } from '@clinks/contracts/booking';
import { publicBooking } from '@clinks/contracts/booking';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { type Tx } from '@clinks/db/scope';
import { publishedCatalog } from '@clinks/domain/booking-catalog';
import { therapists, types } from './catalog.ts';

export async function branding(tx: Tx, tenantId: string, config: BookingSettingsView, webOrigin: string) {
	const [tenant, staff, offered, rules] = await Promise.all([
		tx
			.selectFrom('tenants')
			.select(['name', 'address', 'brandColor', 'logoDataUrl'])
			.where('id', '=', tenantId)
			.executeTakeFirstOrThrow(),
		therapists(tx),
		types(tx),
		tx.selectFrom('availabilityRules').select('userId').where('bookableOnline', '=', true).distinct().execute(),
	]);
	const scheduled = new Set(rules.map((r) => r.userId));
	const onlineStaff = staff.filter((s) => scheduled.has(s.userId));
	const catalog = await tx
		.selectFrom('mediaLibrarySettings')
		.select('id')
		.where('tenantId', '=', tenantId)
		.where('scope', '=', 'physio')
		.where('publicCatalog', '=', true)
		.executeTakeFirst();
	return publicBooking.parse({
		mediaCatalogUrl: catalog ? webLink(webOrigin, publicRoutes.mediaCatalog(tenantId, 'physio')) : undefined,
		practice: { ...config, ...tenant, phone: config.publicPhone },
		...publishedCatalog(offered, onlineStaff),
	});
}
