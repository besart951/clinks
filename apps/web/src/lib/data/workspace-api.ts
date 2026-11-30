import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import { generateVisits } from './mock-visit-needs.ts';
import { MockDocumentShares } from './mock-document-shares.ts';
import type { UserId } from '@clinks/domain/ids';
import type { AppNotification, CommentTarget, MyVisits, NotificationKind, Permission } from '@clinks/domain/types';
import { canSeeContactRole, canSetContactRole, type ContactRole } from '@clinks/domain/contact-roles';
import { myVisits } from '@clinks/domain/spitex-release';
import { MockPlanNotices } from './mock-plan-notices.ts';
import { MockInvoiceArchive } from './mock-invoice-archive.ts';
import { MockInvoiceSends } from './mock-invoice-sends.ts';
import { MockBankImports } from './mock-bank-imports.ts';
import { MockMailSettings } from './mock-mail-settings.ts';
import { MockMailOutgoing } from './mock-mail-outgoing.ts';
import { MockCampaignWorkflow, MockNewsletterConsents, MockNewsletterForms } from './mock-newsletter.ts';
import type { Repository } from '@clinks/contracts/repository';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { syncedTables, type SyncedTableName } from '@clinks/sync-schema/tables';
import { MockApiError, type WorkspaceCache, type TableName, type Tables } from './database.ts';
import { TenantRepository, type RequestContext, type RepositoryConfig } from './repository.ts';
import type { SyncEngine } from '../sync/sync-engine.svelte.ts';
import { SyncedRepository } from '../sync/synced-repository.ts';
import { workspaceTable, type WorkspaceTable } from './workspace-tables.ts';
import { SyncedWorkspaceReads } from '../sync/workspace-reads.ts';

import { contactName } from '@clinks/domain/contacts';

export { contactName };

export class WorkspaceApi {
	readonly #db: WorkspaceCache;
	readonly #context: RequestContext;
	readonly #reads: SyncedWorkspaceReads | null;
	readonly contacts;
	/** Fixed roles of contacts; lists only the roles the caller may see. */
	readonly contactRoles;
	/** The label catalog; groups and options bound to a role only for who sees the role. */
	readonly labelGroups;
	readonly contactLinks;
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
	readonly notifications;
	readonly audit: Pick<Repository<Tables['audit']>, 'list'>;
	/** Demo backend for sending invoices; with the API, `InvoiceDelivery` calls the server instead. */
	readonly invoiceSends: MockInvoiceSends;
	/** Demo backend for bank files; with the API, `BankImports` calls the server instead. */
	readonly bankImports: MockBankImports;
	/** Demo backend for Settings › E-Mail; with the API, `MailSettings` calls the server instead. */
	readonly mailSettings: MockMailSettings;
	/** Demo backend for «Senden»; with the API, `MailOutgoing` calls the server instead. */
	readonly mailOutgoing: MockMailOutgoing;
	readonly documentShares: MockDocumentShares;
	/** Demo backends for the newsletter; with the API, `newsletter.ts` calls the server instead. */
	readonly newsletterForms: MockNewsletterForms;
	readonly newsletterConsents: MockNewsletterConsents;
	readonly campaignWorkflow: MockCampaignWorkflow;
	readonly #comments;

	constructor(db: WorkspaceCache, context: RequestContext, engine: SyncEngine | null = null) {
		this.#db = db;
		this.#context = context;
		this.#reads = engine ? new SyncedWorkspaceReads(engine, context) : null;
		const plan = new MockPlanNotices(db, context);
		const archive = new MockInvoiceArchive(db, context);
		this.invoiceSends = new MockInvoiceSends(db, context, archive);
		this.bankImports = new MockBankImports(db, context);
		this.mailSettings = new MockMailSettings(db, context);
		this.mailOutgoing = new MockMailOutgoing(db, context);
		this.documentShares = new MockDocumentShares(db, context);
		this.newsletterForms = new MockNewsletterForms(db, context);
		this.newsletterConsents = new MockNewsletterConsents(db, context);
		this.campaignWorkflow = new MockCampaignWorkflow(db, context);
		function repository<Name extends SyncedTableName>(
			table: Name,
			options: {
				touches?: TableName[];
				label?: (row: Tables[WorkspaceTable<Name>]) => string;
				visible?: (row: Tables[WorkspaceTable<Name>]) => boolean;
				allows?: (row: Tables[WorkspaceTable<Name>]) => boolean;
				check?: (before: Tables[WorkspaceTable<Name>] | null, after: Tables[WorkspaceTable<Name>]) => void;
				/** Demo backend only: runs inside the write, like a trigger on the server. */
				after?: (before: Tables[WorkspaceTable<Name>] | null, after: Tables[WorkspaceTable<Name>] | null) => void;
			} = {},
		): Repository<Tables[WorkspaceTable<Name>]> {
			const { label, visible, allows, check, after } = options;
			const { read, write, audit } = syncedTables[table];
			const schema = workspaceSchemas[table];
			if (engine) return new SyncedRepository(engine, context, { table, read, write, schema, visible });
			const config: RepositoryConfig<Tables[WorkspaceTable<Name>]> = {
				table: workspaceTable(table),
				read,
				write,
				schema,
				visible,
				allows,
				check,
			};
			if (audit && label) config.audit = { kind: audit, label };
			if (after) config.after = { run: after, touches: options.touches ?? ['notifications'] };
			return new TenantRepository<WorkspaceTable<Name>>(db, context, config);
		}
		this.contacts = repository('contacts', { label: contactName });
		// Each role only to who may see it, and only set by who holds its write right (as RLS and the API do).
		const roleCheck = { grants: (permission: Permission) => context.can(permission), booked: context.booked };
		this.contactRoles = repository('contact_roles', {
			label: (row) => {
				const contact = db.table('contacts').find((candidate) => candidate.id === row.contactId);
				return contact ? contactName(contact) : '';
			},
			visible: (row) => canSeeContactRole(row.role, roleCheck),
			allows: (row) => canSetContactRole(row.role, roleCheck),
		});
		const statusOf = (contactId: string) =>
			db.table('contactRoles').find((entry) => entry.contactId === contactId && entry.role === 'client')?.status ??
			null;
		const seesRole = (row: { role: ContactRole | null }) => row.role === null || canSeeContactRole(row.role, roleCheck);
		this.labelGroups = repository('contact_label_groups', { visible: seesRole, allows: seesRole });
		this.contactLinks = repository('contact_links', {
			label: (row) => {
				const contact = db.table('contacts').find((candidate) => candidate.id === row.contactId);
				return contact ? contactName(contact) : '';
			},
			visible: seesRole,
			allows: (row) => row.role === null || canSetContactRole(row.role, roleCheck),
		});
		this.labels = repository('contact_labels', {
			visible: seesRole,
			allows: seesRole,
			// The server copies the group's role onto the option (trigger); the demo does the same.
			touches: [],
			after: (_before, after) => {
				if (after) after.role = db.table('labelGroups').find((group) => group.id === after.groupId)?.role ?? null;
			},
		});
		// Spitex visits are the plan: the calendar permission alone does not show them (see the sync streams).
		this.appointments = repository('appointments', {
			label: (row) => row.title,
			visible: (row) => row.kind !== 'spitex' || context.can('spitex.read'),
			// Like the API: a new client for a Spitex visit has to be one visits are planned for.
			check: (before, after) => {
				if (
					after.kind === 'spitex' &&
					after.contactId &&
					before?.contactId !== after.contactId &&
					!canPlanVisit(statusOf(after.contactId))
				)
					throw new MockApiError('validation', context.localize('error.ws.client_not_plannable'));
			},
			after: (before, after) => plan.visitChanged(before, after),
		});
		this.folders = repository('folders');
		this.documents = repository('documents', { label: (row) => row.name });
		this.invoices = repository('invoices', {
			label: (row) => row.number,
			after: (before, after) => archive.invoiceChanged(before, after),
		});
		this.expenses = repository('expenses', { label: (row) => row.description });
		this.tasks = repository('tasks', { label: (row) => row.title });
		this.mails = repository('mails', { label: (row) => row.subject });
		this.templates = repository('templates');
		this.campaigns = repository('campaigns', { label: (row) => row.name });
		this.prescriptions = repository('prescriptions', { label: (row) => row.diagnosis });
		this.physioNotes = repository('physio_notes', {
			label: (row) => row.date,
			visible: (row) => row.kind === 'physio',
		});
		this.spitexNotes = repository('spitex_notes', {
			label: (row) => row.date,
			visible: (row) => row.kind === 'spitex',
		});
		this.timeEntries = repository('time_entries');
		this.visitNeeds = repository('spitex_visit_needs', {
			label: (row) => row.title,
			check: (before, after) => {
				const periodChanged =
					!before ||
					before.contactId !== after.contactId ||
					after.startsOn !== before.startsOn ||
					after.endsOn !== before.endsOn;
				if (periodChanged && !canPlanNeed(statusOf(after.contactId)))
					throw new MockApiError('validation', context.localize('error.ws.client_need_inactive'));
			},
			touches: ['appointments'],
			after: (before, after) => {
				if (after && (!before || after.startsOn > before.endsOn)) generateVisits(db, after);
			},
		});
		this.weekReleases = repository('spitex_week_releases', {
			label: (row) => row.weekStart,
			after: (before, after) => plan.releaseChanged(before, after),
		});
		this.notifications = repository('notifications', { visible: (row) => row.userId === context.actorId() });
		this.#comments = {
			contact: repository('contact_comments', { visible: (row) => row.target.kind === 'contact' }),
			invoice: repository('invoice_comments', { visible: (row) => row.target.kind === 'invoice' }),
			task: repository('task_comments', { visible: (row) => row.target.kind === 'task' }),
		};

		const reads = this.#reads;
		this.audit = reads
			? { list: (where) => reads.activity(where) }
			: new TenantRepository<'audit'>(db, context, { table: 'audit', read: 'audit.read', write: 'audit.read' });
	}
	commentsFor(kind: CommentTarget['kind']) {
		return this.#comments[kind];
	}

	async exportTenantData(accountData: Record<string, unknown[]>) {
		if (!this.#reads) return accountData;
		const { tenant, roles, memberships, invitations } = accountData;
		return { tenant, roles, memberships, invitations, ...(await this.#reads.exportModules()) };
	}

	async notify(
		userIds: readonly UserId[],
		kind: NotificationKind,
		message: AppNotification['message'],
		href: string,
	): Promise<void> {
		for (const userId of new Set(userIds)) {
			if (userId !== this.#context.actorId())
				await this.notifications.create({ userId, kind, message, href, read: false });
		}
	}

	/** The caller's own visits in released weeks, with what they need of the clients. */
	myVisits(): Promise<MyVisits> {
		const timeZone =
			this.#db.table('tenants').find((tenant) => tenant.id === this.#context.tenantId())?.timeZone ?? 'Europe/Zurich';
		if (this.#reads) return this.#reads.myVisits(timeZone);
		return this.#db.request(() => {
			const tenantId = this.#context.tenantId();
			const actorId = this.#context.actorId();
			if (!tenantId || !actorId || !this.#context.can('spitex.own.read'))
				throw new MockApiError('unauthorized', this.#context.localize('error.unauthorized'));
			const own = <T extends { tenantId: string }>(rows: T[]) => rows.filter((row) => row.tenantId === tenantId);
			return myVisits(
				{
					appointments: own(this.#db.table('appointments')),
					clients: own(this.#db.table('contacts')),
					releases: own(this.#db.table('weekReleases')),
					links: own(this.#db.table('contactLinks')).filter((row) => row.role === null || row.role === 'client'),
					linked: own(this.#db.table('contacts')),
				},
				actorId,
				timeZone,
			);
		});
	}

	/** Staff of the tenant that can be assigned or mentioned. */
	people(): Promise<
		{ id: UserId; name: string; email: string; avatarColor: string; avatarDataUrl: string | null; jobTitle: string }[]
	> {
		if (this.#reads) return this.#reads.people();
		return this.#db.request(() => {
			const tenantId = this.#context.tenantId();
			const memberships = this.#db
				.table('memberships')
				.filter((row) => row.tenantId === tenantId && row.status === 'active');
			return memberships.flatMap((membership) => {
				const user = this.#db.table('users').find((row) => row.id === membership.userId);
				return user
					? [
							{
								id: user.id,
								name: `${user.firstName} ${user.lastName}`,
								email: user.email,
								avatarColor: user.avatarColor,
								avatarDataUrl: user.avatarDataUrl,
								jobTitle: membership.jobTitle,
							},
						]
					: [];
			});
		});
	}
}
