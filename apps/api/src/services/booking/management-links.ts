import type { BookingSettingsView } from '@clinks/contracts/booking';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { inScope, type Tx } from '@clinks/db/scope';
import { enforceRateLimit } from '../../rate-limit.ts';
import { findLink, issueLink, lifetimes } from '../auth/one-time.ts';
import { missing } from './booking-errors.ts';
import { settings } from './catalog.ts';
import type { Caller, Services, WithConfig } from '../context.ts';
import { type Visit } from './outcome.ts';

export type LinkAccess = Pick<Services, 'db' | 'limiter' | 'now'>;
type Scope = {
	tx: Tx;
	tenantId: string;
	linkId: string;
	visits: Visit[];
	config: BookingSettingsView;
	practiceName: string;
	now: Date;
};

export async function withLink<T>(
	services: LinkAccess,
	token: string,
	caller: Caller,
	work: (scope: Scope) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'booking-manage:' + caller.ip, 100);
	const link = await findLink(services.db, 'booking_manage', token, services.now());
	if (!link?.tenantId || !link.appointmentId) throw missing();
	const { tenantId, appointmentId } = link;
	return inScope(services.db, { tenantId, userId: null }, async (tx) => {
		const practice = await tx
			.selectFrom('tenants')
			.select(['name', 'enabledModules'])
			.where('id', '=', tenantId)
			.executeTakeFirst();
		if (!practice?.enabledModules.includes('physio')) throw missing();
		let query = tx.selectFrom('appointments').selectAll().where('bookingSource', '=', 'online');
		query = link.seriesId ? query.where('seriesId', '=', link.seriesId) : query.where('id', '=', appointmentId);
		const rows = await query.orderBy('startsAt').orderBy('id').forUpdate().execute();
		if (!rows.length) throw missing();

		// A competing change may have invalidated the link while we waited for the appointments.
		const locked = await tx
			.selectFrom('auth.oneTimeTokens')
			.select(['usedAt', 'expiresAt', 'seriesId'])
			.where('id', '=', link.id)
			.where('purpose', '=', 'booking_manage')
			.where('tenantId', '=', tenantId)
			.where('appointmentId', '=', appointmentId)
			.forUpdate()
			.executeTakeFirst();
		const now = services.now();
		if (!locked || locked.usedAt || locked.expiresAt <= now || locked.seriesId !== link.seriesId) throw missing();
		return work({
			tx,
			tenantId,
			visits: rows,
			config: await settings(tx, tenantId),
			linkId: link.id,
			practiceName: practice.name,
			now,
		});
	});
}

function expiresAfter(visits: readonly Visit[], now: Date) {
	return new Date(Math.min(Math.max(...visits.map((v) => +v.endsAt)) + 86_400_000, +now + lifetimes.booking_manage));
}

export async function issueManagementLink(
	tx: Tx,
	services: WithConfig<'WEB_ORIGIN'>,
	tenantId: string,
	visits: readonly Visit[],
	now: Date,
	seriesId?: string | null,
) {
	const link = await issueLink(tx, {
		purpose: 'booking_manage',
		appointmentId: visits[0].id,
		tenantId,
		seriesId: seriesId ?? undefined,
		now,
		expiresAt: expiresAfter(visits, now),
	});
	return webLink(services.config.WEB_ORIGIN, publicRoutes.bookingManage(link.token));
}

export async function extendManagementLink(tx: Tx, linkId: string, visits: readonly Visit[], now: Date) {
	const expiresAt = expiresAfter(visits, now);
	await tx
		.updateTable('auth.oneTimeTokens')
		.set({ expiresAt })
		.where('id', '=', linkId)
		.where('expiresAt', '<', expiresAt)
		.execute();
}
