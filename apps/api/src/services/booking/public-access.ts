import type { BookingSettingsView } from '@clinks/contracts/booking';
import { inScope, type Tx } from '@clinks/db/scope';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { Caller, Services } from '../context.ts';
import { missing } from './booking-errors.ts';
import { settings } from './catalog.ts';

export async function inPractice<T>(
	services: Pick<Services, 'db' | 'limiter'>,
	slug: string,
	caller: Caller,
	work: (tx: Tx, tenantId: string, config: BookingSettingsView) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'booking:' + (caller.ip ?? 'unknown'), 180);
	const route = await services.db
		.selectFrom('auth.bookingPublicRoutes')
		.select('tenantId')
		.where(slug.startsWith('_') ? 'publicToken' : 'slug', '=', slug)
		.where('enabled', '=', true)
		.executeTakeFirst();
	if (!route) throw missing();
	return inScope(services.db, { tenantId: route.tenantId, userId: null }, async (tx) => {
		const s = await settings(tx, route.tenantId);
		const tenant = await tx
			.selectFrom('tenants')
			.select('enabledModules')
			.where('id', '=', route.tenantId)
			.executeTakeFirst();
		if (!s.enabled || !tenant?.enabledModules.includes('physio') || (s.slug !== slug && s.publicToken !== slug))
			throw missing();
		return work(tx, route.tenantId, s);
	});
}
