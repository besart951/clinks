import type { BookingSettingsInput, BookingTypeInput } from '@clinks/contracts/booking';
import { bookingTypeInput } from '@clinks/contracts/booking';
import { asTenantSystem } from '@clinks/db/scope';
import { bookingRecipients, bookingStarterTypes } from '@clinks/domain/booking';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { translate } from '../../i18n.ts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { practiceLocale, settings, therapists, types } from './catalog.ts';
import { asBookingManager, assertStaff, lockConfiguration } from './configuration.ts';
import { bookingTemplateOptions, bookingTemplateSigner } from './default-contract.ts';

export class BookingAdmin {
	readonly #db: Services['db'];

	constructor(db: Services['db']) {
		this.#db = db;
	}

	therapists(claims: AccessClaims) {
		return asBookingManager(this.#db, claims, (tx) => therapists(tx));
	}
	templateOptions(claims: AccessClaims) {
		return asBookingManager(this.#db, claims, (tx, tenantId) =>
			asTenantSystem(tx, { tenantId, userId: claims.sub }, bookingTemplateOptions),
		);
	}
	readSettings(claims: AccessClaims) {
		return asBookingManager(this.#db, claims, (tx, tid) => settings(tx, tid, true));
	}
	saveSettings(claims: AccessClaims, input: BookingSettingsInput) {
		return asBookingManager(this.#db, claims, async (tx, tid) => {
			const templateId = input.defaultContractTemplateId;
			if (
				templateId &&
				!(await asTenantSystem(tx, { tenantId: tid, userId: claims.sub }, (tx) =>
					bookingTemplateSigner(tx, templateId),
				))
			)
				throw new ApiError(400, 'error.validation');
			await settings(tx, tid, true);
			const { revision, ...data } = input;
			const result = await tx
				.updateTable('bookingSettings')
				.set({ ...data, notifyEmails: JSON.stringify(bookingRecipients(data.notifyEmails)) })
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
	listTypes(claims: AccessClaims) {
		return asBookingManager(this.#db, claims, (tx) => types(tx));
	}
	saveType(claims: AccessClaims, id: string | null, input: BookingTypeInput, revision?: number) {
		return asBookingManager(this.#db, claims, async (tx, tenantId) => {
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
		return asBookingManager(this.#db, claims, async (tx) => {
			await tx
				.updateTable('bookingTypes')
				.set({ archived: true })
				.where('id', '=', id)
				.where('archived', '=', false)
				.execute();
		});
	}
	seed(claims: AccessClaims) {
		return asBookingManager(this.#db, claims, async (tx, tenantId) => {
			await lockConfiguration(tx, tenantId);
			const locale = await practiceLocale(tx, tenantId);

			for (const [position, s] of bookingStarterTypes.entries()) {
				await sql`insert into booking_types (id,tenant_id,name,service,duration_minutes,position,seed_key,allow_series,max_series_count)
      values (${uuid()},${tenantId},${translate(locale, s.label)},${s.service},${s.duration},${position},${s.key},${s.count > 1},${s.count})
      on conflict (tenant_id,seed_key) where seed_key is not null do nothing`.execute(tx);
			}
			return types(tx);
		});
	}
}
