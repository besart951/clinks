import { bookingInboxItem } from '@clinks/contracts/booking';
import { asTenantSystem } from '@clinks/db/scope';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services, WithConfig, WithSecrets } from '../context.ts';
import { withPermission } from '../permissions.ts';
import { conflict, missing } from './booking-errors.ts';
import { settings } from './catalog.ts';
import type { IssueBookingContract } from './contract.ts';
import { issueManagementLink } from './management-links.ts';
import { recipient, sendOutcome } from './messages.ts';
import { publicBookingLink } from './outcome.ts';
type Dependencies = Pick<Services, 'db' | 'now'> & { issueContract: IssueBookingContract } & WithConfig<
		'MAIL_FROM' | 'WEB_ORIGIN'
	> &
	WithSecrets<'seal'>;

export function inbox(services: Pick<Services, 'db'>, claims: AccessClaims) {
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
	services: Dependencies,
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
						services.issueContract(
							tx,
							{
								tenantId: s.tenantId,
								partyId,
								templateId,
								requestId: id,
								cancellationHours: config.cancellationCutoffHours,
								verifiedEmail: email,
							},
							caller,
						),
					)
				: null;
		const link = approve
			? await issueManagementLink(tx, services, s.tenantId, [visit], now)
			: publicBookingLink(services, config);
		await sendOutcome(tx, services, {
			tenantId: s.tenantId,
			visits: [visit],
			event: approve ? 'confirmed' : 'declined',
			email,
			link,
			contract: sign,
			note,
		});
		await audit(tx, { tenantId: s.tenantId, actorId: s.userId, action: 'booking.' + decision, target: id }, caller);
	});
}
