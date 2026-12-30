import type { SaveContact } from './contact-write.ts';
import type { SaveExpenseReceipt } from './finance/expense-receipt.ts';
import type { RemoveFolder } from './documents/folders.ts';
import type { Repository } from '@clinks/contracts/repository';
import type { MyVisits } from '@clinks/domain/care';
import type { UserId } from '@clinks/domain/ids';
import type { LocalTableName, SyncedTableName } from '@clinks/sync-schema/tables';
import type { TableName, Tables } from './database.ts';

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
	// These projections have no rows in the workspace snapshot. Access changes refresh the session.
	sync_access: null,
	booking_settings: null,
	booking_types: null,
	booking_type_assignees: null,
	availability_rules: null,
	availability_overrides: null,
} as const satisfies Record<Exclude<LocalTableName, TableName>, TableName | null>;

export type WorkspaceTable<Name extends LocalTableName> = Name extends keyof typeof sharedTableNames
	? (typeof sharedTableNames)[Name]
	: Extract<Name, TableName>;

/** Change notifications and the demo backend use domain collection names. */
export function workspaceTable<Name extends LocalTableName>(table: Name): WorkspaceTable<Name> {
	return (
		table in sharedTableNames ? sharedTableNames[table as keyof typeof sharedTableNames] : table
	) as WorkspaceTable<Name>;
}

export type TableRow<Name extends SyncedTableName> = Tables[WorkspaceTable<Name>];

/** Staff of the tenant that can be assigned or mentioned. */
export interface Person {
	firstName: string;
	lastName: string;
	id: UserId;
	name: string;
	email: string;
	avatarColor: string;
	avatarDataUrl: string | null;
	jobTitle: string;
}

/**
 * Where the workspace's tables live: synced through PowerSync with the API (`syncedWorkspaceTables`), or in the
 * browser in the demo (`DemoWorkspaceTables`, which also plays the server's rules).
 */
export interface WorkspaceTables {
	readonly removeFolder: RemoveFolder;
	readonly saveContact: SaveContact;
	readonly saveExpenseReceipt: SaveExpenseReceipt;
	/** One table; `visible` hides rows the caller may not see, on either backend. */
	repository<Name extends SyncedTableName>(
		table: Name,
		visible?: (row: TableRow<Name>) => boolean,
	): Repository<TableRow<Name>>;
	audit: Pick<Repository<Tables['audit']>, 'list'>;
	/** The caller's own visits in released weeks, with what they need of the clients. */
	myVisits(): Promise<MyVisits>;
	people(): Promise<Person[]>;
	/** The tenant's data for the export, added to what the account API returned. */
	exportTenantData(accountData: Record<string, unknown[]>): Promise<Record<string, unknown>>;
}

export type RepositoryFactory = WorkspaceTables['repository'];
