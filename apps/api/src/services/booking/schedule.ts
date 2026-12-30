import type { AvailabilityOverrideInput, AvailabilityRuleInput } from '@clinks/contracts/booking';
import { availabilityOverrideView } from '@clinks/contracts/booking';
import { inScope, type Tx } from '@clinks/db/scope';
import { detectOverrideConflicts } from '@clinks/domain/availability';
import { roleGrants } from '@clinks/domain/permissions';
import { shiftDate, swissPublicHolidays, type SwissCanton } from '@clinks/domain/swiss-holidays';
import { uuid } from '../../crypto.ts';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { activeRole } from '../permissions.ts';
import { overrides } from './catalog.ts';
import { asBookingManager, assertStaff, lockConfiguration } from './configuration.ts';

export class BookingSchedule {
	readonly #db: Services['db'];

	constructor(db: Services['db']) {
		this.#db = db;
	}

	week(claims: AccessClaims, userId: string, newRules?: AvailabilityRuleInput[]) {
		const me = userId === 'me';
		return this.schedule(claims, async (tx, { tenantId, userId: own }, manager) => {
			if (!me && !manager) throw forbidden();
			const selected = me ? own : userId;
			await assertStaff(tx, [selected]);
			if (newRules) {
				await lockConfiguration(tx, tenantId);
				await tx.deleteFrom('availabilityRules').where('userId', '=', selected).execute();
				if (newRules.length)
					await tx
						.insertInto('availabilityRules')
						.values(newRules.map((r) => ({ ...r, id: uuid(), tenantId, userId: selected })))
						.execute();
			}
			return tx
				.selectFrom('availabilityRules')
				.select(['weekday', 'startMinute', 'endMinute', 'validFrom', 'validUntil', 'bookableOnline'])
				.where('userId', '=', selected)
				.orderBy('weekday')
				.orderBy('startMinute')
				.execute();
		});
	}
	private schedule<T>(
		claims: AccessClaims,
		work: (tx: Tx, scope: { tenantId: string; userId: string }, manager: boolean) => Promise<T>,
	) {
		if (!claims.tenant_id) throw forbidden();
		const scope = { tenantId: claims.tenant_id, userId: claims.sub };
		return inScope(this.#db, scope, async (tx) => {
			const role = await activeRole(tx, scope.tenantId, scope.userId);
			const tenant = await tx
				.selectFrom('tenants')
				.select('enabledModules')
				.where('id', '=', scope.tenantId)
				.executeTakeFirst();
			if (!tenant?.enabledModules.includes('physio')) throw forbidden();
			const manager = roleGrants(role, 'booking.manage');
			if (!manager && !roleGrants(role, 'calendar.write')) throw forbidden();
			return work(tx, scope, manager);
		});
	}
	listOverrides(claims: AccessClaims) {
		return this.schedule(claims, (tx, s, manager) => overrides(tx, manager ? undefined : s.userId));
	}
	saveOverride(claims: AccessClaims, input: AvailabilityOverrideInput, confirmed: boolean) {
		return this.schedule(claims, async (tx, s, manager) => {
			if (input.userId !== s.userId && !manager) throw forbidden();
			if (input.userId) await assertStaff(tx, [input.userId]);
			await lockConfiguration(tx, s.tenantId);
			const appointments = await tx
				.selectFrom('appointments as a')
				.leftJoin('parties as p', 'p.id', 'a.partyId')
				.select(['a.id', 'a.assigneeId', 'a.startsAt', 'a.endsAt', 'a.status', 'p.displayName'])
				.where('a.status', '!=', 'cancelled')
				.where('a.startsAt', '<', new Date(shiftDate(input.endsOn, 2)))
				.where('a.endsAt', '>', new Date(shiftDate(input.startsOn, -1)))
				.execute();
			const conflicts = detectOverrideConflicts(
				input,
				appointments.map((a) => ({
					...a,
					startsAt: a.startsAt.toISOString(),
					endsAt: a.endsAt.toISOString(),
					patientName: a.displayName ?? '',
				})),
			);
			if (conflicts.length && !confirmed) return { override: null, conflicts };
			const row = await tx
				.insertInto('availabilityOverrides')
				.values({ ...input, id: uuid(), tenantId: s.tenantId })
				.returningAll()
				.executeTakeFirstOrThrow();
			return { override: availabilityOverrideView.strip().parse(row), conflicts };
		});
	}
	deleteOverride(claims: AccessClaims, id: string) {
		return this.schedule(claims, async (tx, s, manager) => {
			const row = await tx
				.selectFrom('availabilityOverrides')
				.select('userId')
				.where('id', '=', id)
				.forUpdate()
				.executeTakeFirst();
			if (!row) return;
			if (row.userId !== s.userId && !manager) throw forbidden();
			await tx.deleteFrom('availabilityOverrides').where('id', '=', id).execute();
		});
	}
	importHolidays(claims: AccessClaims, canton: SwissCanton, year: number) {
		return asBookingManager(this.#db, claims, async (tx, tenantId) => {
			await lockConfiguration(tx, tenantId);
			const existing = await tx
				.selectFrom('availabilityOverrides')
				.select(['startsOn', 'endsOn'])
				.where('kind', '=', 'public_holiday')
				.where('userId', 'is', null)
				.where('startMinute', 'is', null)
				.execute();
			const additions = swissPublicHolidays(canton, year).filter(
				(h) => !existing.some((o) => o.startsOn <= h.date && o.endsOn >= h.date),
			);
			if (additions.length)
				await tx
					.insertInto('availabilityOverrides')
					.values(
						additions.map((h) => ({
							id: uuid(),
							tenantId,
							userId: null,
							kind: 'public_holiday' as const,
							startsOn: h.date,
							endsOn: h.date,
							startMinute: null,
							endMinute: null,
							label: h.label,
						})),
					)
					.execute();
			return overrides(tx);
		});
	}
}
