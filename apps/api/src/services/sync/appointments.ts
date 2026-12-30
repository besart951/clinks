import type { Services, WithConfig } from '../context.ts';
import { appointmentChanged } from '../appointments/changes.ts';
import { mailedFromFields } from '../appointments/projection.ts';
import { extendVisitRules } from '../spitex/visit-occurrences.ts';
import { checkVisitBilling } from './billing.ts';
import type { RowHooks } from './row-hooks.ts';
import { dbToFields } from './rows.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & WithConfig<'WEB_ORIGIN'>;

export function appointmentHooks(services: Pick<Services, 'now'>): RowHooks {
	return {
		async prepare(context, change) {
			// Imports bring old and future appointments at once. They confirm nothing.
			if (context.importing) return;
			await checkVisitBilling(context, change);
			const { tx, scope, id } = context;
			const { stored, merged } = change;
			return {
				afterSave: () =>
					appointmentChanged(
						tx,
						services,
						scope.tenantId,
						stored ? mailedFromFields(id, stored) : null,
						mailedFromFields(id, merged),
					),
			};
		},
		removed: ({ tx, scope, id }, before) =>
			appointmentChanged(tx, services, scope.tenantId, mailedFromFields(id, before), null),
	};
}

/** A visit need may generate appointments via a trigger. Assign and notify only for newly created visits. */
export function visitNeedHooks(services: Dependencies): RowHooks {
	return {
		async prepare({ tx, scope, id, importing }) {
			if (importing) return;
			const visits = () =>
				tx.selectFrom('appointments').where('tenantId', '=', scope.tenantId).where('seriesId', '=', id);
			const existing = new Set((await visits().select('id').execute()).map((row) => row.id));
			return {
				async afterSave() {
					const created = (await visits().where('kind', '=', 'spitex').selectAll().execute()).filter(
						(v) => !existing.has(v.id),
					);
					const assigned = await extendVisitRules(tx, { ...scope, services }, id, created);
					for (const visit of assigned)
						await appointmentChanged(
							tx,
							services,
							scope.tenantId,
							null,
							mailedFromFields(visit.id, dbToFields('appointments', visit)),
						);
				},
			};
		},
	};
}
