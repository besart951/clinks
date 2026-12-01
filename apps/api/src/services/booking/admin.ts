import { sql } from 'kysely';
import { inScope, asTenantSystem, type Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import { withPermission, activeRole } from '../permissions.ts';
import type { Services } from '../context.ts';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import { translate } from '../../i18n.ts';
import { practiceLocale, settings, types, overrides, therapists } from './catalog.ts';
import { detectOverrideConflicts } from '@clinks/domain/availability';
import { swissPublicHolidays, type SwissCanton, shiftDate } from '@clinks/domain/swiss-holidays';
import { availabilityOverrideView, bookingTypeInput } from '@clinks/contracts/booking';
import type {
	BookingSettingsInput,
	BookingTypeInput,
	AvailabilityRuleInput,
	AvailabilityOverrideInput,
} from '@clinks/contracts/booking';

async function lockConfiguration(tx: Tx, tenantId: string) {
	await sql`select pg_advisory_xact_lock(hashtextextended(${'booking-config:' + tenantId},0))`.execute(tx);
}
async function assertStaff(tx: Tx, ids: string[]) {
	if (!ids.length) return;
	const staff = await therapists(tx);
	if (!ids.every((id) => staff.some((s) => s.userId === id))) throw new ApiError(400, 'error.validation');
}
export class BookingAdmin {
	readonly services: Services;
	constructor(services: Services) {
		this.services = services;
	}
	manage<T>(claims: AccessClaims, work: (tx: Tx, tenantId: string) => Promise<T>) {
		return withPermission(this.services.db, claims, 'booking.manage', (tx, s) => work(tx, s.tenantId));
	}
	readSettings(claims: AccessClaims) {
		return this.manage(claims, (tx, tid) => settings(tx, tid, true));
	}
	saveSettings(claims: AccessClaims, input: BookingSettingsInput) {
		return this.manage(claims, async (tx, tid) => {
			await settings(tx, tid, true);
			if (input.defaultContractTemplateId) {
				const eligible = await asTenantSystem(tx, { tenantId: tid, userId: claims.sub }, (tx) =>
					this.templateOptions(tx),
				);
				if (!eligible.some((t) => t.id === input.defaultContractTemplateId))
					throw new ApiError(400, 'error.validation');
			}
			const { revision, ...data } = input;
			const result = await tx
				.updateTable('bookingSettings')
				.set({ ...data, notifyEmails: JSON.stringify([...new Set(data.notifyEmails.map((e) => e.toLowerCase()))]) })
				.where('tenantId', '=', tid)
				.where('revision', '=', revision)
				.executeTakeFirst();
			if (result.numUpdatedRows !== 1n) throw new ApiError(409, 'error.conflict');
			return settings(tx, tid);
		}).catch((e: unknown) => {
			if ((e as { code?: string }).code === '23505') throw new ApiError(409, 'error.booking.slug_taken');
			throw e;
		});
	}
	templateOptions(tx: Tx) {
		return sql<{
			id: string;
			title: string;
		}>`select t.id,t.title from contract_templates t join contract_template_versions v on v.id=t.current_version_id and v.tenant_id=t.tenant_id
 where t.scope='physio' and not t.archived and (select count(*) from jsonb_array_elements(v.signer_roles) role where (role->>'required')::boolean)=1
 and exists (select from jsonb_array_elements(v.signer_roles) role where (role->>'required')::boolean and role->>'kind'='external') order by t.title,t.id`
			.execute(tx)
			.then((r) => r.rows);
	}
	listTypes(claims: AccessClaims) {
		return this.manage(claims, (tx) => types(tx));
	}
	saveType(claims: AccessClaims, id: string | null, input: BookingTypeInput, revision?: number) {
		return this.manage(claims, async (tx, tenantId) => {
			const { assigneeIds, ...data } = bookingTypeInput.strip().parse(input);
			const typeId = id ?? uuid();
			await lockConfiguration(tx, tenantId);
			await assertStaff(tx, assigneeIds);
			if (id) {
				const updated = await tx
					.updateTable('bookingTypes')
					.set(data)
					.where('id', '=', id)
					.where('archived', '=', false)
					.where('revision', '=', revision ?? 0)
					.executeTakeFirst();
				if (!updated.numUpdatedRows) throw new ApiError(409, 'error.conflict');
			} else
				await tx
					.insertInto('bookingTypes')
					.values({ ...data, archived: false, id: typeId, tenantId })
					.execute();
			await tx.deleteFrom('bookingTypeAssignees').where('bookingTypeId', '=', typeId).execute();
			if (assigneeIds.length)
				await tx
					.insertInto('bookingTypeAssignees')
					.values(assigneeIds.map((userId) => ({ id: uuid(), tenantId, bookingTypeId: typeId, userId })))
					.execute();
			return (await types(tx)).find((t) => t.id === typeId)!;
		});
	}
	archive(claims: AccessClaims, id: string) {
		return this.manage(claims, async (tx) => {
			await tx
				.updateTable('bookingTypes')
				.set({ archived: true })
				.where('id', '=', id)
				.where('archived', '=', false)
				.execute();
		});
	}
	seed(claims: AccessClaims) {
		return this.manage(claims, async (tx, tenantId) => {
			await lockConfiguration(tx, tenantId);
			const locale = await practiceLocale(tx, tenantId);
			for (const [position, s] of [
				{ service: 'initial', name: translate(locale, 'ui.ws.booking.seed_initial'), duration: 45 },
				{ service: 'general', name: translate(locale, 'ui.ws.booking.seed_followup'), duration: 30 },
			].entries()) {
				await sql`insert into booking_types (id,tenant_id,name,service,duration_minutes,position,seed_key)
    values (${uuid()},${tenantId},${s.name},${s.service},${s.duration},${position},${s.service})
    on conflict (tenant_id,seed_key) where seed_key is not null do nothing`.execute(tx);
			}
			return types(tx);
		});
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
		return inScope(this.services.db, scope, async (tx) => {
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
		return this.manage(claims, async (tx, tenantId) => {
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
