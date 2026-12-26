import { vacationRules } from './vacations.ts';
import { contractScopeAccess, type ContractScope } from '@clinks/domain/contracts';
import { canPlanNeed, canPlanVisit } from '@clinks/domain/client-status';
import type { MergePartiesResponse } from '@clinks/contracts/parties';
import type { Repository } from '@clinks/contracts/repository';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import { newId, type LabelId, type PartyId, type PartyRoleId } from '@clinks/domain/ids';
import { canSetFacet, facetKeys } from '@clinks/domain/party-facets';
import { computePartyDisplayName } from '@clinks/domain/party';
import { planPartyMerge, reboundEmploymentEntries } from '@clinks/domain/party-merge';
import { canSeePartyRole, canSetPartyRole, type PartyRole, type PartyRoleEntry } from '@clinks/domain/party-roles';
import { myVisits, toVisitParty, type VisitLinkedParty } from '@clinks/domain/spitex-release';
import { startOfWeek } from '@clinks/domain/dates';
import type { MyVisits, VisitParty } from '@clinks/domain/care';
import type { LabelGroup } from '@clinks/domain/contact-labels';
import type { Permission } from '@clinks/domain/modules';
import { syncedTables, type SyncedTableName } from '@clinks/sync-schema/tables';
import { stamp, type TableName, type Tables, type WorkspaceCache } from '../data/database.ts';
import { ApiError } from '../data/api-error.ts';
import { MockBankImports } from './bank-imports.ts';
import { MockDocumentShares } from './document-shares.ts';
import { MockInvoiceArchive } from './invoice-archive.ts';
import { MockInvoiceSends } from './invoice-sends.ts';
import { MockMailOutgoing } from './mail-outgoing.ts';
import { MockMailSettings } from './mail-settings.ts';
import { MockCampaignWorkflow, MockNewsletterConsents, MockNewsletterForms } from './newsletter.ts';
import { MockPlanNotices } from './plan-notices.ts';
import { generateVisits } from './visit-needs.ts';
import { careRules } from './care-services.ts';
import { checkPhysioInvoiceWrite } from './physio-billing.ts';
import { careRecordRules } from './care-record.ts';
import { buildPartyAggregateFromCache } from '../data/parties.ts';
import { allowedCaller, mockError, TenantRepository, type RepositoryConfig } from './repository.ts';
import { appendAudit, type RequestContext } from '../data/repository.ts';
import { workspaceTable, type WorkspaceTable } from '../data/workspace-tables.ts';

import type { Person, TableRow, WorkspaceTables } from '../data/workspace-api.ts';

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

/** What the demo enforces for one table, as the server's checks and triggers would. */
export interface DemoRules<Name extends SyncedTableName> {
	touches?: readonly TableName[];
	removeTouches?: readonly TableName[];
	label?: (row: TableRow<Name>) => string;
	/** What the RLS policy hides beyond the table's read permission. */
	visible?: (row: TableRow<Name>) => boolean;
	allows?: (row: TableRow<Name>) => boolean;
	/** The error a removal is refused with. */
	keeps?: (row: TableRow<Name>) => ApiError | null;
	check?: (before: TableRow<Name> | null, after: TableRow<Name>) => void;
	/** Runs inside the write, like a trigger on the server. */
	after?: (before: TableRow<Name> | null, after: TableRow<Name> | null) => void;
}
type DemoRuleMap = { [Name in SyncedTableName]?: DemoRules<Name> };

/** What the demo's contracts know about a party, for its removal and a merge. */
export interface DemoContractArchive {
	scopesForParty(tenant: string, id: string): ContractScope[];
	mergePatient(tenant: string, id: string, source: string): void;
}

/** The workspace's tables in the browser: the demo's database, with the server's rules played along. */
export class DemoWorkspaceTables implements WorkspaceTables {
	readonly #db: WorkspaceCache;
	readonly #context: RequestContext;
	readonly #rules: DemoRuleMap;
	readonly audit: Pick<Repository<Tables['audit']>, 'list'>;
	/** Demo stand-ins for what the API keeps outside the synced tables. */
	readonly invoiceSends: MockInvoiceSends;
	readonly bankImports: MockBankImports;
	readonly mailSettings: MockMailSettings;
	readonly mailOutgoing: MockMailOutgoing;
	readonly documentShares: MockDocumentShares;
	readonly newsletterForms: MockNewsletterForms;
	readonly newsletterConsents: MockNewsletterConsents;
	readonly campaignWorkflow: MockCampaignWorkflow;

	constructor(
		db: WorkspaceCache,
		context: RequestContext,
		private readonly contractArchive: DemoContractArchive | null = null,
		bookings?: import('./booking-state.ts').DemoBookingStore,
	) {
		this.#db = db;
		this.#context = context;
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
		// Working time, as the API's sync guard: own rows only, none in a handed-in week.
		const weekClosed = (row: { tenantId: string; userId: string; date: string }) =>
			db
				.table('workWeeks')
				.some(
					(week) =>
						week.tenantId === row.tenantId && week.userId === row.userId && week.weekStart === startOfWeek(row.date),
				);
		const lockedError = () => {
			const code = 'error.ws.time.week_locked';
			return new ApiError('conflict', context.localize(code), {}, code);
		};
		const workTime = {
			entry: {
				allows: (row: { userId: string }) => row.userId === context.actorId(),
				check: (
					before: { tenantId: string; userId: string; date: string } | null,
					after: { tenantId: string; userId: string; date: string },
				) => {
					if ((before && weekClosed(before)) || weekClosed(after)) throw lockedError();
				},
				keeps: (row: { tenantId: string; userId: string; date: string }) => (weekClosed(row) ? lockedError() : null),
			},
		};
		const partyName = (partyId: string) => db.table('parties').find((row) => row.id === partyId)?.displayName ?? '';
		const roleCheck = { grants: (permission: Permission) => context.can(permission), booked: context.booked };
		const seesRole = (row: { role: PartyRole | null }) => row.role === null || canSeePartyRole(row.role, roleCheck);
		const rename = (partyId: PartyId, displayName: string) => {
			const party = db.table('parties').find((row) => row.id === partyId);
			if (party && displayName) party.displayName = displayName;
		};
		const statusOf = (partyId: string) =>
			db.table('clientFacets').find((entry) => entry.partyId === partyId)?.status ??
			db.table('partyRoles').find((entry) => entry.partyId === partyId && entry.role === 'client')?.status ??
			null;
		this.#rules = {
			parties: {
				label: (row) => row.displayName,
				touches: [],
				removeTouches: partyPartTables,
				keeps: (row) => {
					// Its roles, facets and role-bound relationships leave with a party: only for who may set all of them.
					const settable =
						db
							.table('partyRoles')
							.every((entry) => entry.partyId !== row.id || canSetPartyRole(entry.role, roleCheck)) &&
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
					if (!settable) return new ApiError('forbidden', context.localize('error.forbidden'));
					const scopes = this.contractArchive?.scopesForParty(row.tenantId, row.id) ?? [];
					if (scopes.length) {
						if (!mayMoveContracts(scopes, context)) return mockError(context, 'forbidden', 'error.forbidden');
						const code = 'error.ws.patient_contracts_retained';
						return new ApiError('conflict', context.localize(code), {}, code);
					}
					// Invoices and clinical records keep their party (the real database restricts the removal).
					const needed = (['invoices', 'prescriptions', 'notes', 'visitNeeds'] as const).some((table) =>
						db.table(table).some((record) => record.partyId === row.id),
					);
					return needed ? new ApiError('conflict', context.localize('error.ws.party_in_use')) : null;
				},
				// Like the foreign keys of the real database: a removed party takes everything that belongs to it along.
				after: (before, after) => {
					if (before && !after) removePartyParts(db, before.id);
				},
			},
			party_people: {
				touches: ['parties'],
				after: (_before, after) => {
					if (after) rename(after.partyId, computePartyDisplayName({ kind: 'person', person: after }));
				},
			},
			party_organizations: {
				touches: ['parties'],
				after: (_before, after) => {
					if (after) rename(after.partyId, computePartyDisplayName({ kind: 'organization', organization: after }));
				},
			},
			party_employments: {
				touches: [],
				removeTouches: ['partyContactPoints', 'partyAddresses'],
				after: (before, after) => {
					if (before && !after) detachJobEntries(db, new Map([[before.id, null]]));
					if (!after?.isPrimary) return;
					for (const item of db.table('partyEmployments')) {
						if (
							item.tenantId === after.tenantId &&
							item.personPartyId === after.personPartyId &&
							item.id !== after.id
						) {
							item.isPrimary = false;
						}
					}
				},
			},
			party_contact_points: {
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
			},
			party_addresses: {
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
			},
			party_roles: {
				label: (row) => partyName(row.partyId),
				allows: (row) => canSetPartyRole(row.role, roleCheck),
				touches: ['clientFacets'],
				after: (_before, after) => {
					if (after?.role === 'client' && after.status) {
						const facet = db.table('clientFacets').find((row) => row.partyId === after.partyId);
						if (facet) facet.status = after.status;
					}
				},
			},
			client_facets: {
				label: (row) => partyName(row.partyId),
				allows: () => canSetFacet('client', roleCheck),
				touches: ['partyRoles'],
				after: (_before, after) => {
					if (!after) return;
					const entry = db.table('partyRoles').find((row) => row.partyId === after.partyId && row.role === 'client');
					if (entry) entry.status = after.status;
				},
			},
			patient_facets: {
				label: (row) => partyName(row.partyId),
				allows: () => canSetFacet('patient', roleCheck),
			},
			employee_facets: {
				label: (row) => partyName(row.partyId),
				allows: () => canSetFacet('employee', roleCheck),
			},
			finance_facets: {
				label: (row) => partyName(row.partyId),
				allows: () => canSetFacet('finance', roleCheck),
			},
			referrer_facets: {
				label: (row) => partyName(row.partyId),
				allows: () => canSetFacet('referrer', roleCheck),
			},
			contact_label_groups: { allows: seesRole },
			party_links: {
				label: (row) => partyName(row.partyId),
				allows: (row) => row.role === null || canSetPartyRole(row.role, roleCheck),
			},
			contact_labels: {
				allows: seesRole,
				touches: [],
				after: (_before, after) => {
					if (after) after.role = db.table('labelGroups').find((group) => group.id === after.groupId)?.role ?? null;
				},
			},
			// Spitex visits are the plan: the calendar permission alone does not show them (see the sync streams).
			appointments: {
				label: (row) => row.title,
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
						throw new ApiError('validation', context.localize('error.ws.client_not_plannable'));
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
			},
			documents: { label: (row) => row.name },
			invoices: {
				label: (row) => row.number,
				check: (before, after) => checkPhysioInvoiceWrite(db, context, before, after),
				after: (before, after) => archive.invoiceChanged(before, after),
			},
			expenses: { label: (row) => row.description },
			tasks: {
				label: (row) => row.title,
				visible: (row) =>
					!row.reportVisitId ||
					(row.reportRecipientId === context.actorId() &&
						context.booked('spitex') &&
						context.can('spitex.read') &&
						context.can('calendar.read') &&
						db
							.table('appointments')
							.some(
								(visit) =>
									visit.tenantId === row.tenantId &&
									visit.kind === 'spitex' &&
									visit.id === row.reportVisitId &&
									visit.assigneeId === context.actorId(),
							)),
				keeps: (row) => (row.reportVisitId ? mockError(context, 'forbidden', 'error.forbidden') : null),
				check: (before, after) => {
					if (
						(before?.reportVisitId ?? null) !== (after.reportVisitId ?? null) ||
						(before?.reportRecipientId ?? null) !== (after.reportRecipientId ?? null)
					)
						throw mockError(context, 'forbidden', 'error.forbidden');
					if (
						before?.reportVisitId &&
						(after.title !== before.title ||
							after.description ||
							after.partyId ||
							after.checklist.length ||
							after.labels.length ||
							after.assigneeIds.length !== 1 ||
							after.assigneeIds[0] !== before.reportRecipientId ||
							(before.status === 'done' && after.status !== 'done'))
					)
						throw mockError(context, 'forbidden', 'error.forbidden');
				},
			},
			mails: { label: (row) => row.subject },
			campaigns: { label: (row) => row.name },
			prescriptions: { label: (row) => row.diagnosis },
			physio_notes: {
				label: (row) => row.date,
			},
			spitex_visit_needs: {
				label: (row) => row.title,
				check: (before, after) => {
					const periodChanged =
						!before ||
						before.partyId !== after.partyId ||
						after.startsOn !== before.startsOn ||
						after.endsOn !== before.endsOn;
					if (periodChanged && !canPlanNeed(statusOf(after.partyId)))
						throw new ApiError('validation', context.localize('error.ws.client_need_inactive'));
				},
				touches: ['appointments', 'notifications'],
				after: (before, after) => {
					if (after && (!before || after.startsOn > before.endsOn)) generateVisits(db, after, bookings, plan);
				},
			},
			work_time_blocks: workTime.entry,
			vacation_requests: vacationRules(db, context),
			work_time_days: {
				...workTime.entry,
				check(before, after) {
					workTime.entry.check(before, after);
					if (
						(before?.kind === 'vacation' || after.kind === 'vacation') &&
						(!before ||
							before.kind !== after.kind ||
							before.date !== after.date ||
							before.half !== after.half ||
							before.vacationRequestId !== after.vacationRequestId)
					)
						throw mockError(context, 'forbidden', 'error.forbidden');
					if (
						before?.date !== after.date &&
						db
							.table('workDays')
							.some(
								(d) =>
									d.tenantId === after.tenantId &&
									d.userId === after.userId &&
									d.id !== after.id &&
									d.date === after.date,
							)
					)
						throw mockError(context, 'conflict', 'error.ws.vacation.occupied');
				},
				keeps: (row) =>
					row.kind === 'vacation' ? mockError(context, 'forbidden', 'error.forbidden') : workTime.entry.keeps(row),
			},

			work_time_weeks: {
				label: (row) => row.weekStart,
				allows: (row) => row.userId === context.actorId() || context.can('time.approve'),
				check: (before, after) => {
					const approves = after.status === 'approved';
					if (approves ? !before || !context.can('time.approve') : before || after.userId !== context.actorId())
						throw new ApiError('forbidden', context.localize('error.forbidden'));
				},
				keeps: (row) =>
					context.can('time.approve') || (row.userId === context.actorId() && row.status === 'submitted')
						? null
						: new ApiError('forbidden', context.localize('error.forbidden')),
			},
			work_time_accounts: { label: (row) => String(row.year) },
			employee_target_times: { label: (row) => row.validFrom },
			...careRules(db, context),
			...careRecordRules(db, context),
			spitex_week_releases: {
				label: (row) => row.weekStart,
				after: (before, after) => plan.releaseChanged(before, after),
			},
		};
		this.audit = new TenantRepository<'audit'>(db, context, {
			table: 'audit',
			read: 'audit.read',
			write: 'audit.read',
		});
	}

	repository<Name extends SyncedTableName>(
		table: Name,
		visible?: (row: TableRow<Name>) => boolean,
	): Repository<TableRow<Name>> {
		const rules = (this.#rules[table] ?? {}) as DemoRules<Name>;
		const { label, allows, keeps, check, after } = rules;
		const hidden = rules.visible;
		const { read, write, audit } = syncedTables[table];
		const config: RepositoryConfig<TableRow<Name>> = {
			table: workspaceTable(table),
			read,
			write,
			schema: workspaceSchemas[table],
			visible: hidden && visible ? (row) => hidden(row) && visible(row) : (hidden ?? visible),
			allows,
			keeps,
			check,
		};
		if (audit && label) config.audit = { kind: audit, label };
		if (after)
			config.after = { run: after, removeTouches: rules.removeTouches, touches: rules.touches ?? ['notifications'] };
		return new TenantRepository<WorkspaceTable<Name>>(this.#db, this.#context, config);
	}

	async exportTenantData(accountData: Record<string, unknown[]>) {
		return accountData;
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

	myVisits(): Promise<MyVisits> {
		const timeZone =
			this.#db.table('tenants').find((tenant) => tenant.id === this.#context.tenantId())?.timeZone ?? 'Europe/Zurich';
		return this.#db.request(() => {
			const tenantId = this.#context.tenantId();
			const actorId = this.#context.actorId();
			if (!tenantId || !actorId || !this.#context.can('spitex.own.read'))
				throw new ApiError('unauthorized', this.#context.localize('error.unauthorized'));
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

	people(): Promise<Person[]> {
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
