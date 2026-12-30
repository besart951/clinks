import type { Repository } from '@clinks/contracts/repository';
import type { Tables } from '../database.ts';
import type { RequestContext } from '../repository.ts';
import type { RepositoryFactory } from '../workspace-tables.ts';

type ClinicalNotes = Pick<Repository<Tables['notes']>, 'list' | 'get' | 'create'>;

// Keep the append-only contract even when the adapter supports editing other records.
function clinicalNotes(notes: ClinicalNotes): ClinicalNotes {
	return {
		get: (id) => notes.get(id),
		list: (where) => notes.list(where),
		create: (draft, id) => notes.create(draft, id),
	};
}

export function careCollections(repository: RepositoryFactory, context: Pick<RequestContext, 'actorId' | 'can'>) {
	return {
		physioNotes: clinicalNotes(repository('physio_notes', (row) => row.kind === 'physio')),
		spitexNotes: clinicalNotes(repository('spitex_notes', (row) => row.kind === 'spitex')),
		prescriptions: repository('prescriptions'),
		visitNeeds: repository('spitex_visit_needs'),
		weekReleases: repository('spitex_week_releases'),
		// Planners see all; staff their own services and (by the sync streams) the orders and closed months of their clients.
		careOrders: repository('care_orders'),
		visitServices: repository(
			'visit_services',
			(row) => context.can('spitex.read') || row.userId === context.actorId(),
		),
		careMonths: repository('care_months'),
		physioTariffSettings: repository('physio_tariff_settings'),
		// The care record: planners all of it, staff that of the clients they visit (sync streams, demo rules).
		careGoals: repository('care_goals'),
		medications: repository('medications'),
		vitalLimits: repository('vital_limits'),
		vitalSigns: repository('vital_signs'),
		wounds: repository('wounds'),
		woundEntries: repository('wound_entries'),
	} as const;
}
