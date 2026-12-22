import type { LocalTableName } from '@clinks/sync-schema/tables';
import type { TableName } from './database.ts';

const sharedTableNames = {
	physio_notes: 'notes',
	spitex_notes: 'notes',
	time_entries: 'timeEntries',
	spitex_visit_needs: 'visitNeeds',
	party_people: 'partyPeople',
	party_organizations: 'partyOrganizations',
	party_employments: 'partyEmployments',
	party_contact_points: 'partyContactPoints',
	party_addresses: 'partyAddresses',
	party_roles: 'partyRoles',
	client_facets: 'clientFacets',
	patient_facets: 'patientFacets',
	employee_facets: 'employeeFacets',
	finance_facets: 'financeFacets',
	referrer_facets: 'referrerFacets',
	party_links: 'partyLinks',
	contact_label_groups: 'labelGroups',
	contact_labels: 'labels',
	spitex_week_releases: 'weekReleases',
	work_time_blocks: 'workBlocks',
	work_time_days: 'workDays',
	work_time_weeks: 'workWeeks',
	vacation_requests: 'vacationRequests',
	work_time_accounts: 'workAccounts',
	employee_target_times: 'targetTimes',
	care_orders: 'careOrders',
	visit_services: 'visitServices',
	care_months: 'careMonths',
	physio_tariff_settings: 'physioTariffSettings',
	care_goals: 'careGoals',
	vital_limits: 'vitalLimits',
	vital_signs: 'vitalSigns',
	wound_entries: 'woundEntries',
	visit_parties: 'parties',
	visit_party_addresses: 'partyAddresses',
	visit_party_contact_points: 'partyContactPoints',
	visit_links: 'partyLinks',
	visit_link_parties: 'parties',
	visit_link_contact_points: 'partyContactPoints',
	contact_comments: 'comments',
	task_comments: 'comments',
	invoice_comments: 'comments',
} as const;

export type WorkspaceTable<Name extends LocalTableName> = Name extends keyof typeof sharedTableNames
	? (typeof sharedTableNames)[Name]
	: Extract<Name, TableName>;

/** Change notifications and the demo backend use domain collection names. */
export function workspaceTable<Name extends LocalTableName>(table: Name): WorkspaceTable<Name> {
	return (
		table in sharedTableNames ? sharedTableNames[table as keyof typeof sharedTableNames] : table
	) as WorkspaceTable<Name>;
}
