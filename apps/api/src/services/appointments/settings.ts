import { asTenantSystem, type Tx } from '@clinks/db/scope';
import { defaultAppointmentMail, type AppointmentMailSettings } from '@clinks/domain/appointment-mail';
import { sql } from 'kysely';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { withPermission } from '../permissions.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;
/** Settings › E-Mail › Termine. Saving puts the reminders of upcoming appointments on the new schedule. */
export class AppointmentMailService {
	readonly #services: Dependencies;
	constructor(services: Dependencies) {
		this.#services = services;
	}

	get(claims: AccessClaims): Promise<AppointmentMailSettings> {
		return withPermission(this.#services.db, claims, 'settings.manage', (tx, scope) => settingsOf(tx, scope.tenantId));
	}

	save(claims: AccessClaims, input: AppointmentMailSettings, caller: Caller): Promise<void> {
		return withPermission(this.#services.db, claims, 'settings.manage', async (tx, scope) => {
			await tx
				.updateTable('tenants')
				.set((eb) => ({
					appointmentMail: input,
					revision: eb('revision', '+', 1),
					updatedAt: this.#services.now(),
				}))
				.where('id', '=', scope.tenantId)
				.execute();
			await asTenantSystem(tx, { tenantId: scope.tenantId, userId: scope.userId }, () =>
				reschedule(tx, scope.tenantId, input, this.#services.now()),
			);
			await audit(
				tx,
				{ action: 'tenant.appointment_mail', actorId: scope.userId, tenantId: scope.tenantId, target: scope.tenantId },
				caller,
			);
		});
	}
}
/** The reminders of upcoming appointments after the settings changed: off removes them, new hours move them. */
async function reschedule(tx: Tx, tenantId: string, settings: AppointmentMailSettings, now: Date) {
	await tx.deleteFrom('auth.appointmentReminders').where('tenantId', '=', tenantId).execute();
	if (!settings.reminder) return;
	const hours = sql`make_interval(hours => ${settings.hoursBefore})`;
	await tx
		.insertInto('auth.appointmentReminders')
		.columns(['appointmentId', 'tenantId', 'dueAt'])
		.expression((eb) =>
			eb
				.selectFrom('appointments')
				.select(['id', 'tenantId', sql<Date>`starts_at - ${hours}`.as('dueAt')])
				.where('partyId', 'is not', null)
				.where('status', '!=', 'cancelled')
				.where(sql<boolean>`booking_approval_status is distinct from 'pending'`)
				.where('remindedAt', 'is', null)
				.where(sql<boolean>`starts_at - ${hours} > ${now}`),
		)
		.execute();
}
export async function settingsOf(tx: Tx, tenantId: string): Promise<AppointmentMailSettings> {
	const tenant = await tx
		.selectFrom('tenants')
		.select('appointmentMail')
		.where('id', '=', tenantId)
		.executeTakeFirstOrThrow();
	return { ...defaultAppointmentMail, ...tenant.appointmentMail };
}
