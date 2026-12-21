import type { Repository } from '@clinks/contracts/repository';
import type { UserId } from '@clinks/domain/ids';
import { canSeeFacet } from '@clinks/domain/party-facets';
import { canSeePartyRole, type PartyRole } from '@clinks/domain/party-roles';
import type { AppNotification, NotificationKind } from '@clinks/domain/activity';
import type { MyVisits } from '@clinks/domain/care';
import type { Permission } from '@clinks/domain/modules';
import type { CommentTarget } from '@clinks/domain/tasks';
import type { SyncedTableName } from '@clinks/sync-schema/tables';
import type { Tables } from './database.ts';
import type { RequestContext } from './repository.ts';
import type { WorkspaceTable } from './workspace-tables.ts';

export type TableRow<Name extends SyncedTableName> = Tables[WorkspaceTable<Name>];

/** Staff of the tenant that can be assigned or mentioned. */
export interface Person {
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

/** The workspace's tables as repositories, with what each caller may see of them. */
export class WorkspaceApi {
	readonly #tables: WorkspaceTables;
	readonly #context: RequestContext;
	readonly parties;
	readonly partyPeople;
	readonly partyOrganizations;
	readonly partyEmployments;
	readonly partyContactPoints;
	readonly partyAddresses;
	readonly partyRoles;
	readonly clientFacets;
	readonly patientFacets;
	readonly employeeFacets;
	readonly financeFacets;
	readonly referrerFacets;
	readonly labelGroups;
	readonly partyLinks;
	readonly labels;
	readonly appointments;
	readonly folders;
	readonly documents;
	readonly invoices;
	readonly expenses;
	readonly tasks;
	readonly mails;
	readonly templates;
	readonly campaigns;
	readonly prescriptions;
	readonly physioNotes: Pick<Repository<Tables['notes']>, 'list' | 'get' | 'create'>;
	readonly spitexNotes: Pick<Repository<Tables['notes']>, 'list' | 'get' | 'create'>;
	readonly timeEntries;
	readonly visitNeeds;
	readonly weekReleases;
	readonly workBlocks;
	readonly workDays;
	readonly workWeeks;
	readonly workAccounts;
	readonly vacationRequests;
	readonly targetTimes;
	readonly careOrders;
	readonly visitServices;
	readonly careMonths;
	readonly physioTariffSettings;
	readonly careGoals;
	readonly medications;
	readonly vitalLimits;
	readonly vitalSigns;
	readonly wounds;
	readonly woundEntries;
	readonly notifications;
	readonly audit: Pick<Repository<Tables['audit']>, 'list'>;
	readonly #comments;

	constructor(tables: WorkspaceTables, context: RequestContext) {
		this.#tables = tables;
		this.#context = context;
		const repository = tables.repository.bind(tables);
		const roleCheck = { grants: (permission: Permission) => context.can(permission), booked: context.booked };
		const seesRole = (row: { role: PartyRole | null }) => row.role === null || canSeePartyRole(row.role, roleCheck);

		this.parties = repository('parties');
		this.partyPeople = repository('party_people');
		this.partyOrganizations = repository('party_organizations');
		this.partyEmployments = repository('party_employments');
		this.partyContactPoints = repository('party_contact_points');
		this.partyAddresses = repository('party_addresses');
		this.partyRoles = repository('party_roles', (row) => canSeePartyRole(row.role, roleCheck));
		this.clientFacets = repository('client_facets', () => canSeeFacet('client', roleCheck));
		this.patientFacets = repository('patient_facets', () => canSeeFacet('patient', roleCheck));
		this.employeeFacets = repository('employee_facets', () => canSeeFacet('employee', roleCheck));
		this.financeFacets = repository('finance_facets', () => canSeeFacet('finance', roleCheck));
		this.referrerFacets = repository('referrer_facets', () => canSeeFacet('referrer', roleCheck));
		this.labelGroups = repository('contact_label_groups', seesRole);
		this.partyLinks = repository('party_links', seesRole);
		this.labels = repository('contact_labels', seesRole);
		// Spitex visits are the plan: the calendar permission alone does not show them (see the sync streams).
		this.appointments = repository('appointments', (row) => row.kind !== 'spitex' || context.can('spitex.read'));
		this.folders = repository('folders');
		this.documents = repository('documents');
		this.invoices = repository('invoices');
		this.expenses = repository('expenses');
		this.tasks = repository('tasks');
		this.mails = repository('mails');
		this.templates = repository('templates');
		this.campaigns = repository('campaigns');
		this.prescriptions = repository('prescriptions');
		this.physioNotes = repository('physio_notes', (row) => row.kind === 'physio');
		this.spitexNotes = repository('spitex_notes', (row) => row.kind === 'spitex');
		this.timeEntries = repository('time_entries');
		this.visitNeeds = repository('spitex_visit_needs');
		this.weekReleases = repository('spitex_week_releases');
		// Own rows; approvers also see the team's (the sync streams send nothing else).
		const ownOrTeam = (row: { userId: string }) => row.userId === context.actorId() || context.can('time.approve');
		this.workBlocks = repository('work_time_blocks', ownOrTeam);
		this.workDays = repository('work_time_days', ownOrTeam);
		this.workWeeks = repository('work_time_weeks', ownOrTeam);
		this.vacationRequests = repository('vacation_requests', ownOrTeam);
		this.workAccounts = repository('work_time_accounts', ownOrTeam);
		// One's own target time, and everyone's for who reads the contacts, approves time or manages the team.
		this.targetTimes = repository(
			'employee_target_times',
			(row) =>
				row.userId === context.actorId() ||
				context.can('contacts.read') ||
				context.can('time.approve') ||
				context.can('team.manage'),
		);
		// Planners see all; staff their own services and (by the sync streams) the orders and closed months of their clients.
		this.careOrders = repository('care_orders');
		this.visitServices = repository(
			'visit_services',
			(row) => context.can('spitex.read') || row.userId === context.actorId(),
		);
		this.careMonths = repository('care_months');
		this.physioTariffSettings = repository('physio_tariff_settings');
		// The care record: planners all of it, staff that of the clients they visit (sync streams, demo rules).
		this.careGoals = repository('care_goals');
		this.medications = repository('medications');
		this.vitalLimits = repository('vital_limits');
		this.vitalSigns = repository('vital_signs');
		this.wounds = repository('wounds');
		this.woundEntries = repository('wound_entries');
		this.notifications = repository('notifications', (row) => row.userId === context.actorId());
		this.#comments = {
			party: repository('contact_comments', (row) => row.target.kind === 'party'),
			invoice: repository('invoice_comments', (row) => row.target.kind === 'invoice'),
			task: repository('task_comments', (row) => row.target.kind === 'task'),
		};
		this.audit = tables.audit;
	}

	commentsFor(kind: CommentTarget['kind']) {
		return this.#comments[kind];
	}

	exportTenantData(accountData: Record<string, unknown[]>) {
		return this.#tables.exportTenantData(accountData);
	}

	async notify(
		userIds: readonly UserId[],
		kind: NotificationKind,
		message: AppNotification['message'],
		href: string,
	): Promise<void> {
		// A batch can outlive a sign-out or a workspace switch between two writes.
		const tenant = this.#context.tenantId();
		const actor = this.#context.actorId();
		for (const userId of new Set(userIds)) {
			if (actor !== this.#context.actorId() || tenant !== this.#context.tenantId()) return;
			if (userId !== actor) await this.notifications.create({ userId, kind, message, href, read: false });
		}
	}

	/** The caller's own visits in released weeks, with what they need of the clients. */
	myVisits(): Promise<MyVisits> {
		return this.#tables.myVisits();
	}

	/** Staff of the tenant that can be assigned or mentioned. */
	people(): Promise<Person[]> {
		return this.#tables.people();
	}
}
