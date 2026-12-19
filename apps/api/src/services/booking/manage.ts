import { inScope, asTenantSystem, type Tx } from '@clinks/db/scope';
import { bookingAddress } from './patient.ts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import { bookingInboxItem } from '@clinks/contracts/booking';
import { issueBookingContract } from '../contracts/issue.ts';
import { findLink, issueLink, lifetimes } from '../one-time.ts';
import { availability, releaseExpired, conflict, missing, settings } from './catalog.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import { ApiError } from '../../errors.ts';
import { audit } from '../audit.ts';

import { withPermission } from '../permissions.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services, Caller } from '../context.ts';

import { reserveStaff } from '../staff-lock.ts';
import { bookingConflict, selectSlot } from './holds.ts';
import { sendOutcome, visitSummary, publicBookingLink, type Visit } from './messages.ts';

async function withLink<T>(
	services: Services,
	token: string,
	caller: Caller,
	work: (
		tx: Tx,
		tid: string,
		visits: Visit[],
		config: Awaited<ReturnType<typeof settings>>,
		linkId: string,
	) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'booking-manage:' + caller.ip, 100);
	const now = services.now(),
		link = await findLink(services.db, 'booking_manage', token, now);
	if (!link?.tenantId || !link.appointmentId) throw missing();
	const { tenantId } = link;
	return inScope(services.db, { tenantId, userId: null }, async (tx) => {
		const practice = await tx
			.selectFrom('tenants')
			.select('enabledModules')
			.where('id', '=', tenantId)
			.executeTakeFirst();
		if (!practice?.enabledModules.includes('physio')) throw missing();
		let query = tx.selectFrom('appointments').selectAll().where('bookingSource', '=', 'online');
		query = link.seriesId ? query.where('seriesId', '=', link.seriesId) : query.where('id', '=', link.appointmentId!);
		const rows = await query.orderBy('startsAt').orderBy('id').forUpdate().execute();
		if (!rows.length) throw missing();
		return work(tx, tenantId, rows, await settings(tx, tenantId), link.id);
	});
}
export function manage(services: Services, token: string, caller: Caller) {
	return withLink(services, token, caller, async (tx, tid, visits, config) => {
		const tenant = await tx.selectFrom('tenants').select('name').where('id', '=', tid).executeTakeFirstOrThrow();
		return {
			appointments: visits.map((v) => visitSummary(v, config.cancellationCutoffHours, services.now())),
			practiceName: tenant.name,
			phone: config.publicPhone,
			slugOrToken: config.slug ?? config.publicToken,
			typeId: visits[0].bookingTypeId!,
		};
	});
}
async function recipient(tx: Tx, appointmentId: string) {
	const email = await bookingAddress(tx, appointmentId);
	if (!email) throw missing();
	return email;
}

async function change(
	services: Services,
	token: string,
	caller: Caller,
	id?: string,
	slot?: { assigneeId: string; startsAt: string },
) {
	return withLink(services, token, caller, async (tx, tid, visits, config, linkId) => {
		const now = services.now(),
			rows = id
				? visits.filter((v) => v.id === id)
				: visits.filter((v) => v.startsAt > now && v.status !== 'cancelled');
		if (id && !rows.length) throw missing();
		if (!rows.length) return;
		const changed: Visit[] = [];
		for (const visit of rows) {
			if (visit.status === 'cancelled' && !slot) continue;
			if (!visitSummary(visit, config.cancellationCutoffHours, now).canSelfManage)
				throw new ApiError(409, 'error.booking.cutoff');
			if (slot && visit.startsAt.valueOf() === Date.parse(slot.startsAt) && visit.assigneeId === slot.assigneeId)
				continue;
			if (slot && !config.enabled) throw missing();
			await reserveStaff(tx, tid, [
				...(visit.assigneeId ? [visit.assigneeId] : []),
				...(slot ? [slot.assigneeId] : []),
			]);
			let values: Partial<Pick<Visit, 'status' | 'assigneeId' | 'startsAt' | 'endsAt'>> = { status: 'cancelled' };
			if (slot) {
				await releaseExpired(tx, now);
				const state = await availability(tx, config, visit.bookingTypeId!, now, visit.id),
					next = selectSlot(state, slot);
				values = { startsAt: new Date(next.startsAt), endsAt: new Date(next.endsAt), assigneeId: next.assigneeId };
			}
			const row = await tx
				.updateTable('appointments')
				.set({ ...values, revision: visit.revision + 1, updatedAt: now, remindedAt: null })
				.where('id', '=', visit.id)
				.returningAll()
				.executeTakeFirstOrThrow();
			changed.push(row);
		}
		if (!changed.length) return;
		if (slot) {
			const expiresAt = new Date(
				Math.min(
					Math.max(...changed.map((v) => v.endsAt.valueOf())) + 86_400_000,
					now.valueOf() + lifetimes.booking_manage,
				),
			);
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ expiresAt })
				.where('id', '=', linkId)
				.where('expiresAt', '<', expiresAt)
				.execute();
		}
		await sendOutcome(
			tx,
			services,
			tid,
			changed,
			slot ? 'rescheduled' : 'cancelled',
			await recipient(tx, changed[0].id),
			webLink(services.config.WEB_ORIGIN, publicRoutes.bookingManage(token)),
		);
		await audit(
			tx,
			{
				tenantId: tid,
				actorId: null,
				action: slot ? 'booking.rescheduled' : 'booking.cancelled',
				target: changed[0].id,
			},
			caller,
		);
	}).catch(bookingConflict);
}
export const cancel = (s: Services, t: string, c: Caller, id?: string) => change(s, t, c, id);
export const reschedule = (
	s: Services,
	t: string,
	c: Caller,
	id: string,
	slot: { assigneeId: string; startsAt: string },
) => change(s, t, c, id, slot);

export function inbox(services: Services, claims: AccessClaims) {
	return withPermission(services.db, claims, 'booking.manage', async (tx) => {
		const rows = await tx
			.selectFrom('appointments as a')
			.innerJoin('parties as p', 'p.id', 'a.partyId')
			.innerJoin('bookingTypes as t', 't.id', 'a.bookingTypeId')
			.select(['a.id', 'a.partyId', 'a.startsAt', 'a.endsAt', 'a.seriesId', 'a.bookingMeta', 'p.displayName', 't.name'])
			.where('a.bookingApprovalStatus', '=', 'pending')
			.where('a.status', '=', 'planned')
			.orderBy('a.startsAt')
			.execute();
		return rows.map((r) =>
			bookingInboxItem.parse({
				appointmentId: r.id,
				partyId: r.partyId,
				patientName: r.displayName,
				bookingTypeName: r.name,
				startsAt: r.startsAt.toISOString(),
				endsAt: r.endsAt.toISOString(),
				seriesId: r.seriesId,
				...r.bookingMeta,
			}),
		);
	});
}
export function decide(
	services: Services,
	claims: AccessClaims,
	caller: Caller,
	id: string,
	approve: boolean,
	note?: string,
) {
	return withPermission(services.db, claims, 'booking.manage', async (tx, s) => {
		const row = await tx
			.selectFrom('appointments')
			.selectAll()
			.where('id', '=', id)
			.where('bookingSource', '=', 'online')
			.forUpdate()
			.executeTakeFirst();
		if (!row) throw missing();
		const decision = approve ? 'approved' : 'declined';
		if (row.bookingApprovalStatus === decision) return;
		if (row.bookingApprovalStatus !== 'pending' || row.status !== 'planned') throw conflict();
		const now = services.now();
		const visit = await tx
			.updateTable('appointments')
			.set({
				status: approve ? 'confirmed' : 'cancelled',
				bookingApprovalStatus: decision,
				updatedAt: now,
				revision: row.revision + 1,
			})
			.where('id', '=', id)
			.returningAll()
			.executeTakeFirstOrThrow();
		const config = await settings(tx, s.tenantId);
		const email = await recipient(tx, id),
			templateId = config.defaultContractTemplateId,
			partyId = row.partyId;
		const sign =
			approve && templateId && partyId
				? await asTenantSystem(tx, s, (tx) =>
						issueBookingContract(
							tx,
							services,
							{ tenantId: s.tenantId, partyId, templateId, requestId: id, verifiedEmail: email },
							caller,
						),
					)
				: null;
		let link = publicBookingLink(services, config);
		if (approve) {
			const management = await issueLink(tx, {
				purpose: 'booking_manage',
				appointmentId: id,
				tenantId: s.tenantId,
				now,
				expiresAt: new Date(visit.endsAt.valueOf() + 86400000),
			});
			link = webLink(services.config.WEB_ORIGIN, publicRoutes.bookingManage(management.token));
		}
		await sendOutcome(tx, services, s.tenantId, [visit], approve ? 'confirmed' : 'declined', email, link, sign, note);
		await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: 'booking.' + decision, target: id }, caller);
	});
}
