import { contractScopeAccess, type ContractScope } from '@clinks/domain/contracts';
import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import type { MergePartiesResponse } from '@clinks/contracts/parties';
import type { Repository } from '@clinks/contracts/repository';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { newId, type LabelId, type PartyId, type PartyRoleId, type UserId } from '@clinks/domain/ids';
import { canSeeFacet, canSetFacet, facetKeys } from '@clinks/domain/party-facets';
import { computePartyDisplayName } from '@clinks/domain/party';
import { planPartyMerge, reboundEmploymentEntries } from '@clinks/domain/party-merge';
import { canSeePartyRole, canSetPartyRole, type PartyRole, type PartyRoleEntry } from '@clinks/domain/party-roles';
import { myVisits, toVisitParty, type VisitLinkedParty } from '@clinks/domain/spitex-release';
import type {
	AppNotification,
	CommentTarget,
	LabelGroup,
	MyVisits,
	NotificationKind,
	Permission,
	VisitParty,
} from '@clinks/domain/types';
import { syncedTables, type SyncedTableName } from '@clinks/sync-schema/tables';
import type { SyncEngine } from '../sync/sync-engine.svelte.ts';
import { SyncedRepository } from '../sync/synced-repository.ts';
import { SyncedWorkspaceReads } from '../sync/workspace-reads.ts';
import { MockApiError, stamp, type TableName, type Tables, type WorkspaceCache } from './database.ts';
import { MockBankImports } from './mock-bank-imports.ts';
import { MockDocumentShares } from './mock-document-shares.ts';
import { MockInvoiceArchive } from './mock-invoice-archive.ts';
import { MockInvoiceSends } from './mock-invoice-sends.ts';
import { MockMailOutgoing } from './mock-mail-outgoing.ts';
import { MockMailSettings } from './mock-mail-settings.ts';
import { MockCampaignWorkflow, MockNewsletterConsents, MockNewsletterForms } from './mock-newsletter.ts';
import { MockPlanNotices } from './mock-plan-notices.ts';
import { generateVisits } from './mock-visit-needs.ts';
import { buildPartyAggregateFromCache } from './parties.ts';
import {
	allowedCaller,
	appendAudit,
	mockError,
	TenantRepository,
	type RepositoryConfig,
	type RequestContext,
} from './repository.ts';
import { workspaceTable, type WorkspaceTable } from './workspace-tables.ts';

/** The tables holding the parts of a party, which leave with it. */
const partyPartTables = [
	'partyPeople',
	'partyOrganizations',
	'partyEmployments',
	'partyContactPoints',
	'partyAddresses',
	'partyRoles',
	'clientFacets',
	'patientFacets',
	'employeeFacets',
	'financeFacets',
	'referrerFacets',
	'partyLinks',
] as const satisfies readonly TableName[];

/** Mirrors the employment FK and primary collision handling when a demo organisation or job is removed. */
function detachJobEntries(db: WorkspaceCache, jobs: ReadonlyMap<string, null>) {
	if (!jobs.size) return;
	for (const table of ['partyContactPoints', 'partyAddresses'] as const) {
		const entries = db.table(table);
		const updates = reboundEmploymentEntries(entries, jobs);
		for (const row of entries) {
			const update = updates.get(row.id);
			if (update) Object.assign(row, update, { revision: row.revision + 1, updatedAt: new Date().toISOString() });
		}
	}
}

function removePartyParts(db: WorkspaceCache, partyId: PartyId) {
	const jobs = db.table('partyEmployments').filter((row) => row.organizationPartyId === partyId);
	detachJobEntries(db, new Map(jobs.map((row) => [row.id, null])));
	const owned = (row: { partyId: PartyId }) => row.partyId === partyId;
	for (const table of partyPartTables) {
		if (table === 'partyEmployments')
			db.replace(
				table,
				db.table(table).filter((row) => row.personPartyId !== partyId && row.organizationPartyId !== partyId),
			);
		else if (table === 'partyLinks')
			db.replace(
				table,
				db.table(table).filter((row) => !owned(row) && row.linkedPartyId !== partyId),
			);
		else db.replace(table, db.table(table).filter((row) => !owned(row)) as never);
	}
}

function mayMoveContracts(scopes: ContractScope[], context: RequestContext) {
	return scopes.every((scope) => {
		const { module, read, write } = contractScopeAccess[scope];
		return (!module || context.booked(module)) && context.can(read) && context.can(write);
	});
}
export class WorkspaceApi {
	readonly #db: WorkspaceCache;
	readonly #context: RequestContext;
	readonly #reads: SyncedWorkspaceReads | null;
	readonly parties;
	readonly partyPeople;
	readonly partyOrganizations;
	readonly partyEmployments;
	readonly partyContactPoints;
	readonly partyAddresses;
	/** Fixed roles of parties; lists only the roles the caller may see. */
	readonly partyRoles;
	readonly clientFacets;
	readonly patientFacets;
	readonly employeeFacets;
	readonly financeFacets;
	readonly referrerFacets;
	/** The label catalog; groups and options bound to a role only for who sees the role. */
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

	constructor(
		db: WorkspaceCache,
		context: RequestContext,
		engine: SyncEngine | null = null,
		private readonly contractArchive: {
			scopesForParty(tenant: string, id: string): ContractScope[];
			mergePatient(tenant: string, id: string, source: string): void;
		} | null = null,
	) {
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
				touches?: readonly TableName[];
				removeTouches?: readonly TableName[];
				label?: (row: Tables[WorkspaceTable<Name>]) => string;
				visible?: (row: Tables[WorkspaceTable<Name>]) => boolean;
				allows?: (row: Tables[WorkspaceTable<Name>]) => boolean;
				/** Demo backend only: the error a removal is refused with. */
				keeps?: (row: Tables[WorkspaceTable<Name>]) => MockApiError | null;
				check?: (before: Tables[WorkspaceTable<Name>] | null, after: Tables[WorkspaceTable<Name>]) => void;
				/** Demo backend only: runs inside the write, like a trigger on the server. */
				after?: (before: Tables[WorkspaceTable<Name>] | null, after: Tables[WorkspaceTable<Name>] | null) => void;
			} = {},
		): Repository<Tables[WorkspaceTable<Name>]> {
			const { label, visible, allows, keeps, check, after } = options;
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
				keeps,
				check,
			};
			if (audit && label) config.audit = { kind: audit, label };
			if (after)
				config.after = {
					run: after,
					removeTouches: options.removeTouches,
					touches: options.touches ?? ['notifications'],
				};
			return new TenantRepository<WorkspaceTable<Name>>(db, context, config);
		}
		const partyName = (partyId: string) => db.table('parties').find((row) => row.id === partyId)?.displayName ?? '';
		const roleCheck = { grants: (permission: Permission) => context.can(permission), booked: context.booked };
		const seesRole = (row: { role: PartyRole | null }) => row.role === null || canSeePartyRole(row.role, roleCheck);

		const rename = (partyId: PartyId, displayName: string) => {
			const party = db.table('parties').find((row) => row.id === partyId);
			if (party && displayName) party.displayName = displayName;
		};
		this.parties = repository('parties', {
			label: (row) => row.displayName,
			touches: [],
			removeTouches: partyPartTables,
			keeps: (row) => {
				// Its roles, facets and role-bound relationships leave with a party: only for who may set all of them.
				const settable =
					db.table('partyRoles').every((entry) => entry.partyId !== row.id || canSetPartyRole(entry.role, roleCheck)) &&
					facetKeys.every(
						(facet) =>
							canSetFacet(facet, roleCheck) || !db.table(`${facet}Facets`).some((entry) => entry.partyId === row.id),
					) &&
					db
						.table('partyLinks')
						.every(
							(link) =>
								(link.partyId !== row.id && link.linkedPartyId !== row.id) ||
								link.role === null ||
								canSetPartyRole(link.role, roleCheck),
						);
				if (!settable) return new MockApiError('forbidden', context.localize('error.forbidden'));
				const scopes = this.contractArchive?.scopesForParty(row.tenantId, row.id) ?? [];
				if (scopes.length) {
					if (!mayMoveContracts(scopes, context)) return mockError(context, 'forbidden', 'error.forbidden');
					const code = 'error.ws.patient_contracts_retained';
					return new MockApiError('conflict', context.localize(code), {}, code);
				}
				// Invoices and clinical records keep their party (the real database restricts the removal).
				const needed = (['invoices', 'prescriptions', 'notes', 'visitNeeds'] as const).some((table) =>
					db.table(table).some((record) => record.partyId === row.id),
				);
				return needed ? new MockApiError('conflict', context.localize('error.ws.party_in_use')) : null;
			},
			// Like the foreign keys of the real database: a removed party takes everything that belongs to it along.
			after: (before, after) => {
				if (before && !after) removePartyParts(db, before.id);
			},
		});
		this.partyPeople = repository('party_people', {
			touches: ['parties'],
			after: (_before, after) => {
				if (after) rename(after.partyId, computePartyDisplayName({ kind: 'person', person: after }));
			},
		});
		this.partyOrganizations = repository('party_organizations', {
			touches: ['parties'],
			after: (_before, after) => {
				if (after) rename(after.partyId, computePartyDisplayName({ kind: 'organization', organization: after }));
			},
		});
		this.partyEmployments = repository('party_employments', {
			touches: [],
			removeTouches: ['partyContactPoints', 'partyAddresses'],
			after: (before, after) => {
				if (before && !after) detachJobEntries(db, new Map([[before.id, null]]));
				if (!after?.isPrimary) return;
				for (const item of db.table('partyEmployments')) {
					if (item.tenantId === after.tenantId && item.personPartyId === after.personPartyId && item.id !== after.id) {
						item.isPrimary = false;
					}
				}
			},
		});
		this.partyContactPoints = repository('party_contact_points', {
			touches: [],
			after: (_before, after) => {
				if (!after?.isPrimary) return;
				for (const point of db.table('partyContactPoints')) {
					if (
						point.tenantId === after.tenantId &&
						point.partyId === after.partyId &&
						point.channel === after.channel &&
						point.context === after.context &&
						point.employmentId === after.employmentId &&
						point.id !== after.id
					) {
						point.isPrimary = false;
					}
				}
			},
		});
		this.partyAddresses = repository('party_addresses', {
			touches: [],
			after: (_before, after) => {
				if (!after?.isPrimary) return;
				for (const addr of db.table('partyAddresses')) {
					if (
						addr.tenantId === after.tenantId &&
						addr.partyId === after.partyId &&
						addr.context === after.context &&
						addr.employmentId === after.employmentId &&
						addr.id !== after.id
					) {
						addr.isPrimary = false;
					}
				}
			},
		});
		this.partyRoles = repository('party_roles', {
			label: (row) => partyName(row.partyId),
			visible: (row) => canSeePartyRole(row.role, roleCheck),
			allows: (row) => canSetPartyRole(row.role, roleCheck),
			touches: ['clientFacets'],
			after: (_before, after) => {
				if (after?.role === 'client' && after.status) {
					const facet = db.table('clientFacets').find((row) => row.partyId === after.partyId);
					if (facet) facet.status = after.status;
				}
			},
		});
		this.clientFacets = repository('client_facets', {
			label: (row) => partyName(row.partyId),
			visible: () => canSeeFacet('client', roleCheck),
			allows: () => canSetFacet('client', roleCheck),
			touches: ['partyRoles'],
			after: (_before, after) => {
				if (!after) return;
				const entry = db.table('partyRoles').find((row) => row.partyId === after.partyId && row.role === 'client');
				if (entry) entry.status = after.status;
			},
		});
		this.patientFacets = repository('patient_facets', {
			label: (row) => partyName(row.partyId),
			visible: () => canSeeFacet('patient', roleCheck),
			allows: () => canSetFacet('patient', roleCheck),
		});
		this.employeeFacets = repository('employee_facets', {
			label: (row) => partyName(row.partyId),
			visible: () => canSeeFacet('employee', roleCheck),
			allows: () => canSetFacet('employee', roleCheck),
		});
		this.financeFacets = repository('finance_facets', {
			label: (row) => partyName(row.partyId),
			visible: () => canSeeFacet('finance', roleCheck),
			allows: () => canSetFacet('finance', roleCheck),
		});
		this.referrerFacets = repository('referrer_facets', {
			label: (row) => partyName(row.partyId),
			visible: () => canSeeFacet('referrer', roleCheck),
			allows: () => canSetFacet('referrer', roleCheck),
		});
		const statusOf = (partyId: string) =>
			db.table('clientFacets').find((entry) => entry.partyId === partyId)?.status ??
			db.table('partyRoles').find((entry) => entry.partyId === partyId && entry.role === 'client')?.status ??
			null;
		this.labelGroups = repository('contact_label_groups', { visible: seesRole, allows: seesRole });
		this.partyLinks = repository('party_links', {
			label: (row) => partyName(row.partyId),
			visible: seesRole,
			allows: (row) => row.role === null || canSetPartyRole(row.role, roleCheck),
		});
		this.labels = repository('contact_labels', {
			visible: seesRole,
			allows: seesRole,
			touches: [],
			after: (_before, after) => {
				if (after) after.role = db.table('labelGroups').find((group) => group.id === after.groupId)?.role ?? null;
			},
		});
		// Spitex visits are the plan: the calendar permission alone does not show them (see the sync streams).
		this.appointments = repository('appointments', {
			label: (row) => row.title,
			visible: (row) => row.kind !== 'spitex' || context.can('spitex.read'),
			check: (before, after) => {
				if (
					(before?.reserveState ?? null) !== (after.reserveState ?? null) ||
					(before?.reserveState && (before.assigneeId !== after.assigneeId || before.kind !== after.kind))
				)
					throw mockError(context, 'conflict', 'error.conflict');
				if (
					after.kind === 'spitex' &&
					after.partyId &&
					before?.partyId !== after.partyId &&
					!canPlanVisit(statusOf(after.partyId))
				)
					throw new MockApiError('validation', context.localize('error.ws.client_not_plannable'));
			},
			removeTouches: ['visitReserves'],
			after: (before, after) => {
				plan.visitChanged(before, after);
				if (before && !after)
					db.replace(
						'visitReserves',
						db.table('visitReserves').filter((row) => row.id !== before.id || row.tenantId !== before.tenantId),
					);
			},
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
					before.partyId !== after.partyId ||
					after.startsOn !== before.startsOn ||
					after.endsOn !== before.endsOn;
				if (periodChanged && !canPlanNeed(statusOf(after.partyId)))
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
			party: repository('contact_comments', { visible: (row) => row.target.kind === 'party' }),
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

	/** Mock implementation matching `POST /parties/merge`. */
	mergeParties(keepId: PartyId, mergeId: PartyId): Promise<MergePartiesResponse> {
		const changed: TableName[] = [
			'parties',
			...partyPartTables,
			'appointments',
			'invoices',
			'tasks',
			'mails',
			'prescriptions',
			'notes',
			'visitNeeds',
			'documents',
			'comments',
			'newsletterConsents',
			'audit',
		];
		const mergeRecords = () => {
			const { tenantId, actorId } = allowedCaller(this.#context, 'contacts.write');
			if (keepId === mergeId) throw mockError(this.#context, 'validation', 'error.validation');
			const keep = buildPartyAggregateFromCache(this.#db, tenantId, keepId);
			const merge = buildPartyAggregateFromCache(this.#db, tenantId, mergeId);
			if (!keep || !merge) throw mockError(this.#context, 'not_found', 'error.ws.not_found');

			const roleCheck = { grants: (p: Permission) => this.#context.can(p), booked: this.#context.booked };
			if (!mayMoveContracts(this.contractArchive?.scopesForParty(tenantId, mergeId) ?? [], this.#context))
				throw mockError(this.#context, 'forbidden', 'error.forbidden');
			for (const entry of merge.roles) {
				if (!canSetPartyRole(entry.role, roleCheck)) throw mockError(this.#context, 'forbidden', 'error.forbidden');
			}
			for (const key of facetKeys) {
				if (merge.facets[key] && !canSetFacet(key, roleCheck)) {
					throw mockError(this.#context, 'forbidden', 'error.forbidden');
				}
			}

			const links = this.#db
				.table('partyLinks')
				.filter(
					(row) =>
						row.tenantId === tenantId &&
						(row.partyId === keepId ||
							row.partyId === mergeId ||
							row.linkedPartyId === keepId ||
							row.linkedPartyId === mergeId),
				);
			const groupMap = new Map<LabelId | string, Pick<LabelGroup, 'id' | 'multiple'>>(
				this.#db
					.table('labelGroups')
					.filter((group) => group.tenantId === tenantId)
					.map((group) => [group.id, { id: group.id, multiple: group.multiple }]),
			);
			const labelGroupByLabel = new Map(
				this.#db
					.table('labels')
					.filter((label) => label.tenantId === tenantId)
					.map((label) => [label.id, groupMap.get(label.groupId)]),
			);
			const plan = planPartyMerge(keep, merge, links, { groupOf: (id) => labelGroupByLabel.get(id) });
			if (!plan.ok) throw mockError(this.#context, 'validation', 'error.validation');

			const now = new Date().toISOString();
			const bump = <T extends { revision: number; updatedAt: string }>(row: T): T => ({
				...row,
				revision: row.revision + 1,
				updatedAt: now,
			});

			this.#db.replace(
				'parties',
				this.#db
					.table('parties')
					.filter((row) => row.id !== mergeId)
					.map((row) => (row.id === keepId ? bump({ ...plan.party }) : row)),
			);
			if (plan.identity.kind === 'person') {
				const person = plan.identity.person;
				this.#db.replace(
					'partyPeople',
					this.#db
						.table('partyPeople')
						.filter((row) => row.partyId !== mergeId)
						.map((row) => (row.partyId === keepId ? bump(person) : row)),
				);
			} else {
				const org = plan.identity.organization;
				this.#db.replace(
					'partyOrganizations',
					this.#db
						.table('partyOrganizations')
						.filter((row) => row.partyId !== mergeId)
						.map((row) => (row.partyId === keepId ? bump(org) : row)),
				);
			}

			const keepRoles = this.#db.table('partyRoles').filter((row) => row.partyId === keepId);
			const keptRoleKinds = new Set(keepRoles.map((row) => row.role));
			const newRoles = plan.roles
				.filter((entry) => !keptRoleKinds.has(entry.role))
				.map((entry) =>
					stamp<PartyRoleEntry>({
						id: newId<PartyRoleId>(),
						tenantId,
						partyId: keepId,
						role: entry.role,
						status: entry.status,
					}),
				);
			this.#db.replace('partyRoles', [
				...this.#db.table('partyRoles').filter((row) => row.partyId !== mergeId),
				...newRoles,
			]);

			this.#db.replace('partyEmployments', [
				...this.#db
					.table('partyEmployments')
					.filter(
						(row) =>
							row.personPartyId !== keepId &&
							row.personPartyId !== mergeId &&
							row.organizationPartyId !== keepId &&
							row.organizationPartyId !== mergeId,
					),
				...plan.employments.map((emp) => bump(emp)),
			]);
			const reboundOthers = <R extends Tables['partyContactPoints'] | Tables['partyAddresses']>(
				rows: readonly R[],
			): R[] => {
				const others = rows.filter((row) => row.partyId !== keepId && row.partyId !== mergeId);
				const updates = reboundEmploymentEntries(others, plan.employmentReplacements);
				return others.map((row) => {
					const update = updates.get(row.id);
					return update ? bump({ ...row, ...update }) : row;
				});
			};
			this.#db.replace('partyContactPoints', [
				...reboundOthers(this.#db.table('partyContactPoints')),
				...plan.contactPoints.map((point) => bump(point)),
			]);
			this.#db.replace('partyAddresses', [
				...reboundOthers(this.#db.table('partyAddresses')),
				...plan.addresses.map((address) => bump(address)),
			]);

			const replaceFacet = <
				K extends 'clientFacets' | 'patientFacets' | 'employeeFacets' | 'financeFacets' | 'referrerFacets',
			>(
				table: K,
				facet: Tables[K] | undefined,
			) => {
				const rest = this.#db.table(table).filter((row) => row.partyId !== keepId && row.partyId !== mergeId);
				this.#db.replace(table, (facet ? [...rest, bump({ ...facet, partyId: keepId })] : rest) as Tables[K][]);
			};
			replaceFacet('clientFacets', plan.facets.client);
			replaceFacet('patientFacets', plan.facets.patient);
			replaceFacet('employeeFacets', plan.facets.employee);
			replaceFacet('financeFacets', plan.facets.finance);
			replaceFacet('referrerFacets', plan.facets.referrer);

			const untouchedLinks = this.#db
				.table('partyLinks')
				.filter(
					(row) =>
						row.partyId !== keepId &&
						row.partyId !== mergeId &&
						row.linkedPartyId !== keepId &&
						row.linkedPartyId !== mergeId,
				);
			this.#db.replace('partyLinks', [...untouchedLinks, ...plan.links.map((link) => bump(link))]);

			const repointRequired = <K extends 'invoices' | 'prescriptions' | 'notes' | 'visitNeeds'>(table: K) => {
				this.#db.replace(
					table,
					this.#db
						.table(table)
						.map((row) => (row.partyId === mergeId ? bump({ ...row, partyId: keepId }) : row)) as Tables[K][],
				);
			};
			const repointOptional = <K extends 'appointments' | 'tasks' | 'mails'>(table: K) => {
				this.#db.replace(
					table,
					this.#db
						.table(table)
						.map((row) => (row.partyId === mergeId ? bump({ ...row, partyId: keepId }) : row)) as Tables[K][],
				);
			};
			repointOptional('appointments');
			repointRequired('invoices');
			repointOptional('tasks');
			repointOptional('mails');
			repointRequired('prescriptions');
			repointRequired('notes');
			repointRequired('visitNeeds');
			this.#db.replace(
				'newsletterConsents',
				this.#db
					.table('newsletterConsents')
					.map((row) => (row.partyId === mergeId ? { ...row, partyId: keepId } : row)),
			);
			this.#db.replace(
				'comments',
				this.#db
					.table('comments')
					.map((row) =>
						row.target.kind === 'party' && row.target.id === mergeId
							? bump({ ...row, target: { kind: 'party', id: keepId } })
							: row,
					),
			);
			this.#db.replace(
				'documents',
				this.#db.table('documents').map((doc) => {
					if (!doc.targets.some((t) => t.kind === 'party' && t.id === mergeId)) return doc;
					const seen = new Set<string>();
					const nextTargets = doc.targets
						.map((t) => (t.kind === 'party' && t.id === mergeId ? { kind: 'party' as const, id: keepId } : t))
						.filter((t) => {
							const key = `${t.kind}:${t.id}`;
							if (seen.has(key)) return false;
							seen.add(key);
							return true;
						});
					return bump({ ...doc, targets: nextTargets });
				}),
			);

			appendAudit(this.#db, {
				tenantId,
				actorId,
				action: 'party.merged',
				mergedId: mergeId,
				target: { kind: 'party', id: keepId, label: plan.party.displayName },
			});
			return { partyId: keepId, mergedId: mergeId };
		};
		return this.#db.request(mergeRecords, changed, () => {
			const tenantId = this.#context.tenantId();
			if (tenantId) this.contractArchive?.mergePatient(tenantId, keepId, mergeId);
		});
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
			const clients: VisitParty[] = [];
			const linked: VisitLinkedParty[] = [];
			for (const party of own(this.#db.table('parties'))) {
				const parts = {
					contactPoints: this.#db.table('partyContactPoints').filter((row) => row.partyId === party.id),
					addresses: this.#db.table('partyAddresses').filter((row) => row.partyId === party.id),
				};
				const client = toVisitParty(party, parts);
				clients.push(client);
				linked.push({ id: party.id, displayName: party.displayName, phone: client.phone });
			}
			return myVisits(
				{
					appointments: own(this.#db.table('appointments')),
					clients,
					releases: own(this.#db.table('weekReleases')),
					links: own(this.#db.table('partyLinks')).filter((row) => row.role === null || row.role === 'client'),
					linked,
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
