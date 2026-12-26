import type { VacationRequest } from '@clinks/domain/vacations';
import type { ShiftWindow } from '@clinks/domain/spitex-capacity';
import type { TargetTimeEntry, WorkAccount, WorkBlock, WorkDay, WorkWeek } from '@clinks/domain/work-time';
import type { CareMonth, CareOrder, VisitService } from '@clinks/domain/care-services';
import type { PhysioTariffSettings } from '@clinks/domain/physio-tariff';
import type { CareGoal, Medication, VitalLimits, VitalSign, Wound, WoundEntry } from '@clinks/domain/care-record';
import type { ReserveCandidate } from '@clinks/domain/spitex-reserve';
import { ApiError } from './api-error.ts';
import type { DocumentShareView } from '@clinks/contracts/documents';
import type { PartyId, TenantId } from '@clinks/domain/ids';
import type {
	ClientFacet,
	EmployeeFacet,
	FinanceFacet,
	PatientFacet,
	ReferrerFacet,
} from '@clinks/domain/party-facets';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import type { PartyEmployment } from '@clinks/domain/party-employments';
import type { PartyLink } from '@clinks/domain/party-links';
import type { PartyRoleEntry } from '@clinks/domain/party-roles';
import type { OrganizationProfile, Party, PersonProfile } from '@clinks/domain/party';
import type { BankEntryView, BankImportView } from '@clinks/contracts/finance';
import type { MailSenderView, StoredMailDomain } from '@clinks/contracts/mail';
import type { ConsentView, NewsletterFormView } from '@clinks/contracts/newsletter';
import type { AppNotification, AuditEntry } from '@clinks/domain/activity';
import type { Appointment } from '@clinks/domain/appointments';
import type { TimeEntry, VisitNeed, WeekRelease } from '@clinks/domain/care';
import type { ContactLabel, LabelGroup } from '@clinks/domain/contact-labels';
import type { Folder, StoredDocument } from '@clinks/domain/documents';
import type { Expense, Invoice, InvoiceSend } from '@clinks/domain/invoices';
import type { Campaign, MailMessage, MailTemplate } from '@clinks/domain/mail';
import type { ClinicalNote, Prescription } from '@clinks/domain/physio';
import type { RecordMeta } from '@clinks/domain/records';
import type { Comment, Task } from '@clinks/domain/tasks';
import type { BrowserSession, Invitation, Membership, Role, Tenant, User } from '@clinks/domain/tenancy';
import type { StorageSettings } from '@clinks/domain/storage';

/** The demo's send log: the server keeps the link token's hash in its own table, the demo keeps it on the row. */
export type MockInvoiceSend = InvoiceSend & { token: string | null; attempts: number };

/** The demo's bank files and their credits (apps/api: bank_imports, bank_entries). */
export type MockBankImport = Omit<BankImportView, 'repeated'> & {
	tenantId: TenantId;
	sha256: string;
	documentId: string;
};
export type MockBankEntry = Omit<BankEntryView, 'suggestions'> & { tenantId: TenantId; bankRef: string };

/** The demo's sender domains and senders (apps/api: mail_domains, mail_senders). */
export type MockMailDomain = StoredMailDomain & { tenantId: TenantId };
export type MockMailSender = Omit<MailSenderView, 'active'> & { tenantId: TenantId };
/** The demo's filing address per workspace (apps/api: auth.mail_inbound_addresses). */
export type MockFilingAddress = { id: string; tenantId: TenantId; address: string };
/** The demo's «Teilen-Link» (apps/api: document_shares; the server keeps only a hash of the token). */
export type MockDocumentShare = DocumentShareView & { tenantId: TenantId; documentId: string; token: string };
/** The demo's newsletter: forms, sign-ups waiting for their link, the consent log and blocked addresses. */
export type MockNewsletterForm = NewsletterFormView & { tenantId: TenantId };
export type MockNewsletterRequest = {
	id: string;
	tenantId: TenantId;
	formId: string;
	firstName: string;
	lastName: string;
	email: string;
	/** The server keeps only a hash in auth.one_time_tokens; the demo keeps the token. */
	token: string;
	createdAt: string;
};
export type MockNewsletterConsent = ConsentView & { tenantId: TenantId; partyId: PartyId; campaignId: string | null };

export interface Tables {
	tenants: Tenant;
	users: User;
	roles: Role;
	memberships: Membership;
	invitations: Invitation;
	sessions: BrowserSession;
	parties: Party;
	partyPeople: PersonProfile;
	partyOrganizations: OrganizationProfile;
	partyEmployments: PartyEmployment;
	partyContactPoints: PartyContactPoint;
	partyAddresses: PartyAddress;
	partyRoles: PartyRoleEntry;
	clientFacets: ClientFacet;
	patientFacets: PatientFacet;
	employeeFacets: EmployeeFacet;
	financeFacets: FinanceFacet;
	referrerFacets: ReferrerFacet;
	partyLinks: PartyLink;
	labelGroups: LabelGroup;
	labels: ContactLabel;
	mediaOffers: {
		id: string;
		tenantId: TenantId;
		scope: import('@clinks/domain/media').MediaScope;
		versions: import('@clinks/contracts/media-offers').OfferView[];
	};
	appointments: Appointment;
	mediaEditorial: {
		id: string;
		tenantId: TenantId;
		scope: import('@clinks/domain/media').MediaScope;
		records: import('@clinks/contracts/media-editorial').EditorialRecord[];
		published: (Omit<import('@clinks/contracts/media-editorial').EditorialPublished, 'draft'> & {
			draft: import('@clinks/contracts/media-editorial').EditorialDetails;
		})[];
		sources: import('@clinks/contracts/media-editorial').EditorialIndex['sources'];
	};
	mediaSettings: {
		id: string;
		scope: import('@clinks/domain/media').MediaScope;
		tenantId: TenantId;
		settings: import('@clinks/contracts/media-settings').LibrarySettings;
		storage?: import('@clinks/contracts/media-settings').StorageInventory;
	};
	workWindows: {
		id: string;
		tenantId: TenantId;
		userId: string;
		weekStart: string;
		revision: number;
		windows: ShiftWindow[];
	};
	visitReserves: { id: string; tenantId: TenantId; sourceLabel: string | null; candidates: ReserveCandidate[] };
	folders: Folder;
	documents: StoredDocument;
	invoices: Invoice;
	expenses: Expense;
	tasks: Task;
	comments: Comment;
	mails: MailMessage;
	templates: MailTemplate;
	campaigns: Campaign;
	prescriptions: Prescription;
	notes: ClinicalNote;
	timeEntries: TimeEntry;
	visitNeeds: VisitNeed;
	weekReleases: WeekRelease;
	workBlocks: WorkBlock;
	workDays: WorkDay;
	workWeeks: WorkWeek;
	workAccounts: WorkAccount;
	vacationRequests: VacationRequest;
	targetTimes: TargetTimeEntry;
	careOrders: CareOrder;
	visitServices: VisitService;
	careMonths: CareMonth;
	physioTariffSettings: PhysioTariffSettings;
	careGoals: CareGoal;
	medications: Medication;
	vitalLimits: VitalLimits;
	vitalSigns: VitalSign;
	wounds: Wound;
	woundEntries: WoundEntry;
	notifications: AppNotification;
	audit: AuditEntry & { mergedId?: string };
	storageSettings: StorageSettings;
	invoiceSends: MockInvoiceSend;
	bankImports: MockBankImport;
	bankEntries: MockBankEntry;
	mailDomains: MockMailDomain;
	mailSenders: MockMailSender;
	mailFilingAddresses: MockFilingAddress;
	newsletterForms: MockNewsletterForm;
	newsletterRequests: MockNewsletterRequest;
	newsletterConsents: MockNewsletterConsent;
	documentShares: MockDocumentShare;
}

export type TableName = keyof Tables;
export type Snapshot = { [Name in TableName]: Tables[Name][] };

export const tableNames: readonly TableName[] = [
	'tenants',
	'users',
	'roles',
	'memberships',
	'invitations',
	'sessions',
	'parties',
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
	'labelGroups',
	'labels',
	'mediaOffers',
	'appointments',
	'workWindows',
	'visitReserves',
	'mediaSettings',
	'mediaEditorial',
	'folders',
	'documents',
	'invoices',
	'expenses',
	'tasks',
	'comments',
	'mails',
	'templates',
	'campaigns',
	'prescriptions',
	'notes',
	'timeEntries',
	'visitNeeds',
	'weekReleases',
	'workBlocks',
	'workDays',
	'workWeeks',
	'workAccounts',
	'vacationRequests',
	'targetTimes',
	'careOrders',
	'visitServices',
	'careMonths',
	'physioTariffSettings',
	'careGoals',
	'medications',
	'vitalLimits',
	'vitalSigns',
	'wounds',
	'woundEntries',
	'notifications',
	'audit',
	'storageSettings',
	'invoiceSends',
	'bankImports',
	'bankEntries',
	'mailDomains',
	'mailSenders',
	'mailFilingAddresses',
	'newsletterForms',
	'newsletterRequests',
	'newsletterConsents',
	'documentShares',
];

export interface NetworkConditions {
	minLatency: number;
	maxLatency: number;
	failureRate: number;
	offline: boolean;
}

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
}

export interface DatabaseOptions {
	storage: StorageLike | null;
	seed: () => Snapshot;
	conditions: () => NetworkConditions;
	localize: (key: string) => string;
	random?: () => number;
	sleep?: (milliseconds: number) => Promise<void>;
}

const storageKey = 'clinks.workspace.database.v2';

function defaultSleep(milliseconds: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

export function emptySnapshot(): Snapshot {
	return Object.fromEntries(tableNames.map((name) => [name, []])) as unknown as Snapshot;
}

type CacheOptions = Pick<DatabaseOptions, 'seed' | 'storage' | 'localize'>;

/** What a request goes through before it runs: the demo's simulated network, or the refusal of local writes. */
type RequestGate = (changed: readonly TableName[]) => Promise<void>;

/**
 * Local snapshot and table-change subscriptions. The connected workspace caches its authenticated account here.
 */
export class WorkspaceCache {
	#data: Snapshot;
	readonly #options: CacheOptions;
	readonly #key: string;
	readonly #gate: RequestGate;
	#listeners = new Set<(table: TableName) => void>();
	#pending = 0;
	#pendingListeners = new Set<(pending: number) => void>();

	constructor(options: CacheOptions, key = storageKey, gate?: RequestGate) {
		this.#key = key;
		this.#options = options;
		// The connected workspace only caches its account here: its writes go through the API.
		this.#gate =
			gate ??
			(async (changed) => {
				if (changed.length) throw new ApiError('validation', options.localize('error.ws.unavailable'));
			});
		this.#data = this.#load() ?? options.seed();
		this.#persist();
	}

	get pending() {
		return this.#pending;
	}

	/** Runs one simulated API call. Reads and writes inside `operation` are synchronous and atomic. */
	async request<T>(operation: () => T, changed: readonly TableName[] = [], persistRelated?: () => void): Promise<T> {
		this.#setPending(this.#pending + 1);
		try {
			await this.#gate(changed);
			const before = changed.length > 0 ? structuredClone(this.#pick(changed)) : null;
			const result = operation();
			if (changed.length > 0) this.#commit(changed, before, persistRelated);
			return structuredClone(result);
		} finally {
			this.#setPending(this.#pending - 1);
		}
	}

	table<Name extends TableName>(name: Name): Tables[Name][] {
		return this.#data[name];
	}

	replace<Name extends TableName>(name: Name, rows: Tables[Name][]) {
		(this.#data as { [table: string]: unknown })[name] = rows;
	}

	/**
	 * Takes rows a real backend owns (the signed-in account, its tenants and roles) and replaces local rows
	 * with the same id, for the account settings and session snapshot.
	 */
	merge(rows: Partial<Snapshot>) {
		const changed = Object.keys(rows) as TableName[];
		for (const name of changed) {
			const incoming = rows[name] as { id: string }[];
			const ids = new Set(incoming.map((row) => row.id));
			const kept = (this.#data[name] as { id: string }[]).filter((row) => !ids.has(row.id));
			(this.#data as { [table: string]: unknown })[name] = [...kept, ...incoming];
		}
		this.#commit(changed, null);
	}

	removeImported(tenantId: TenantId, imported: ReadonlyMap<TableName, Set<string>>) {
		const tables = [...imported.keys()];
		const before = this.#pick(tables);
		for (const [table, ids] of imported) {
			const rows = this.#data[table].filter(
				(row) => !('tenantId' in row && row.tenantId === tenantId && ids.has(row.id)),
			);
			this.replace(table, rows);
		}
		this.#commit(tables, before);
	}

	/** Tells screens that a table changed elsewhere (e.g. in the synced local database). */
	touch(table: TableName) {
		this.#emit(table);
	}

	on(listener: (table: TableName) => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	onPending(listener: (pending: number) => void): () => void {
		this.#pendingListeners.add(listener);
		return () => this.#pendingListeners.delete(listener);
	}

	reset() {
		this.#data = this.#options.seed();
		this.#persist();
		for (const name of tableNames) this.#emit(name);
	}

	clear() {
		this.#data = emptySnapshot();
		this.#options.storage?.removeItem(this.#key);
	}

	export(): Snapshot {
		return structuredClone(this.#data);
	}

	#pick(names: readonly TableName[]) {
		return Object.fromEntries(names.map((name) => [name, this.#data[name]])) as Partial<Snapshot>;
	}

	#commit(changed: readonly TableName[], before: Partial<Snapshot> | null, persistRelated?: () => void) {
		let persisted = false;
		try {
			this.#persist();
			persisted = true;
			persistRelated?.();
		} catch {
			if (before) for (const name of changed) (this.#data as { [key: string]: unknown })[name] = before[name];
			if (persisted && before) this.#persist();
			throw new ApiError('storage_full', this.#options.localize('error.ws.storage_full'));
		}
		for (const name of changed) this.#emit(name);
	}

	#emit(name: TableName) {
		for (const listener of this.#listeners) listener(name);
	}

	#setPending(value: number) {
		this.#pending = value;
		for (const listener of this.#pendingListeners) listener(value);
	}

	#load(): Snapshot | null {
		const raw = this.#options.storage?.getItem(this.#key);
		if (!raw) return null;
		try {
			const parsed = JSON.parse(raw) as Partial<Snapshot>;
			const snapshot = emptySnapshot();
			for (const name of tableNames)
				if (Array.isArray(parsed[name])) (snapshot as { [key: string]: unknown })[name] = parsed[name];
			return snapshot;
		} catch {
			return null;
		}
	}

	#persist() {
		this.#options.storage?.setItem(this.#key, JSON.stringify(this.#data));
	}
}

/** The demo's database: every request waits like a network would, and fails when the simulation says so. */
export function mockDatabase(options: DatabaseOptions): WorkspaceCache {
	return new WorkspaceCache(options, storageKey, async () => {
		const conditions = options.conditions();
		const random = options.random ?? Math.random;
		const latency = conditions.minLatency + random() * Math.max(conditions.maxLatency - conditions.minLatency, 0);
		await (options.sleep ?? defaultSleep)(latency);
		if (conditions.offline) throw new ApiError('offline', options.localize('error.ws.offline'));
		if (random() < conditions.failureRate) throw new ApiError('internal', options.localize('error.internal'));
	});
}

export function stamp<T extends RecordMeta>(
	record: Omit<T, 'revision' | 'createdAt' | 'updatedAt'>,
	now = new Date(),
): T {
	const time = now.toISOString();
	return { ...record, revision: 1, createdAt: time, updatedAt: time } as T;
}
