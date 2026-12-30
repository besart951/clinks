import { type Tx } from '@clinks/db/scope';
import type { OrderDates } from '@clinks/domain/care-services';
import { defaultClientStatus } from '@clinks/domain/client-status';
import type { CareOrderId, PartyId } from '@clinks/domain/ids';
import { planCodes, type ModuleKey, type Permission } from '@clinks/domain/modules';
import { plansOrders, renewalsDue } from '@clinks/domain/order-notice';
import { roleGrants } from '@clinks/domain/permissions';
import { planIncludes } from '@clinks/domain/plans';
import { calendarDateIn } from '@clinks/domain/zoned-day';

export async function orderRecipients(tx: Tx, tenantId: string, userId?: string) {
	const tenant = await tx
		.selectFrom('tenants')
		.select(['timeZone', 'enabledModules', 'plan'])
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	const plan = planCodes.find((code) => code === tenant.plan);
	const booked = (module: ModuleKey) => !!plan && planIncludes(plan, module) && tenant.enabledModules.includes(module);
	const recipients = new Set<string>();
	if (booked('spitex')) {
		let query = tx
			.selectFrom('memberships as m')
			.innerJoin('roles as r', 'r.id', 'm.roleId')
			.select(['m.userId', 'r.kind', 'r.permissions'])
			.where('m.tenantId', '=', tenantId)
			.where('m.platformAccess', '=', false)
			.where('m.status', '=', 'active');
		if (userId) query = query.where('m.userId', '=', userId);
		for (const row of await query.execute()) {
			const role = { kind: row.kind, permissions: row.permissions as Permission[] };
			if (plansOrders({ booked, grants: (p) => roleGrants(role, p) })) recipients.add(row.userId);
		}
	}
	return { zone: tenant.timeZone, recipients };
}

/** Read dates only. A join on the active client role excludes archived, paused and departed clients. */
export async function dueOrders(tx: Tx, tenantId: string, zone: string, now: Date, partyId?: string) {
	const day = calendarDateIn(now.toISOString(), zone);
	let query = tx
		.selectFrom('care_orders as o')
		.innerJoin('parties as p', 'p.id', 'o.partyId')
		.innerJoin('party_roles as r', 'r.partyId', 'p.id')
		.select(['o.id', 'o.partyId', 'o.validFrom', 'o.validUntil', 'r.status'])
		.where('o.tenantId', '=', tenantId)
		.where('o.validUntil', '>=', day)
		.where('p.archived', '=', false)
		.where('r.role', '=', 'client');
	if (partyId) query = query.where('o.partyId', '=', partyId);
	const orders: OrderDates[] = [];
	for (const row of await query.execute()) {
		if ((row.status ?? defaultClientStatus) !== 'active') continue;
		orders.push({
			id: row.id as CareOrderId,
			partyId: row.partyId as PartyId,
			validFrom: row.validFrom,
			validUntil: row.validUntil,
		});
	}
	return renewalsDue(orders, day);
}
