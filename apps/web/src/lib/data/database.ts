import type { DocumentShareView } from '@clinks/contracts/documents';
import {
	newId,
	type ContactId,
	type ContactLinkId,
	type ContactRoleId,
	type LabelGroupId,
	type LabelId,
	type TenantId,
} from '@clinks/domain/ids';
import { labelColors } from '@clinks/domain/contact-labels';
import { rolesFromLegacyTags } from '@clinks/domain/contact-roles';
import type { BankEntryView, BankImportView } from '@clinks/contracts/finance';
import type { MailSenderView, StoredMailDomain } from '@clinks/contracts/mail';
import type { ConsentView, NewsletterFormView } from '@clinks/contracts/newsletter';
import type {
	AppNotification,
	Appointment,
	AuditEntry,
	BaseRecord,
	BrowserSession,
	Campaign,
	ClinicalNote,
	Comment,
	Contact,
	ContactRoleEntry,
	ContactLabel,
	ContactLink,
	LabelGroup,
	Expense,
	Folder,
	Invitation,
	Invoice,
	InvoiceSend,
	MailMessage,
	MailTemplate,
	Membership,
	Prescription,
	Role,
	StoredDocument,
	Task,
	Tenant,
	TimeEntry,
	User,
	VisitNeed,
	WeekRelease,
} from '@clinks/domain/types';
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
export type MockNewsletterConsent = ConsentView & { tenantId: TenantId; contactId: string; campaignId: string | null };

export interface Tables {
	tenants: Tenant;
	users: User;
	roles: Role;
	memberships: Membership;
	invitations: Invitation;
	sessions: BrowserSession;
	contacts: Contact;
	contactRoles: ContactRoleEntry;
	contactLinks: ContactLink;
	labelGroups: LabelGroup;
	labels: ContactLabel;
	appointments: Appointment;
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
	notifications: AppNotification;
	audit: AuditEntry;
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
	'contacts',
	'contactRoles',
	'contactLinks',
	'labelGroups',
	'labels',
	'appointments',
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

export type ErrorCode =
	| 'validation'
	| 'not_found'
	| 'conflict'
	| 'unauthorized'
	| 'forbidden'
	| 'locked'
	| 'rate_limited'
	| 'offline'
	| 'storage_full'
	| 'internal';

/** Carries a message that is already localized, like errors from the real API. */
export class MockApiError extends Error {
	readonly code: ErrorCode;
	readonly serverCode?: string;
	readonly fields: { [field: string]: string };

	constructor(code: ErrorCode, message: string, fields: { [field: string]: string } = {}, serverCode?: string) {
		super(message);
		this.name = 'MockApiError';
		this.code = code;
		this.serverCode = serverCode;
		this.fields = fields;
	}
}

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

const storageKey = 'clinks.workspace.database.v1';

function defaultSleep(milliseconds: number) {
	return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Demo data saved before roles and labels: the role tags («Klient:in», …) become rows of `contactRoles`, the other
 * tags options of the group «Etiketten», as the server's migrations 0038 and 0040 do. `tagsOf` gives a contact's
 * old tags; each contact's are handled once.
 */
export function moveLegacyTags(
	snapshot: Snapshot,
	tagsOf: (contact: Contact) => readonly string[] | undefined,
	makeId: () => string = () => newId(),
) {
	const now = new Date().toISOString();
	const stamp = { revision: 1, createdAt: now, updatedAt: now };
	const rest = new Map<Contact, string[]>();
	for (const contact of snapshot.contacts) {
		const { roles, tags } = rolesFromLegacyTags(tagsOf(contact) ?? []);
		if (tags.length) rest.set(contact, tags);
		for (const role of roles)
			snapshot.contactRoles.push({
				id: makeId() as ContactRoleId,
				tenantId: contact.tenantId,
				contactId: contact.id,
				role,
				status: role === 'client' ? 'active' : null,
				...stamp,
			});
	}
	return {
		/** Gives the other tags as options of «Etiketten»; run after the catalog exists (or it adds the group). */
		toLabels() {
			for (const [contact, tags] of rest)
				contact.labels = [
					...new Set([...contact.labels, ...tags.map((tag) => tagLabel(snapshot, contact.tenantId, tag, makeId))]),
				];
		},
	};
}

/** The option of «Etiketten» named like the tag, added (with the group) if the workspace has none. */
export function tagLabel(
	snapshot: Snapshot,
	tenantId: TenantId,
	tag: string,
	makeId: () => string = () => newId(),
): LabelId {
	const now = new Date().toISOString();
	const stamp = { revision: 1, createdAt: now, updatedAt: now };
	let group = snapshot.labelGroups.find(
		(row) => row.tenantId === tenantId && row.role === null && row.name === 'Etiketten',
	);
	if (!group) {
		group = {
			id: makeId() as LabelGroupId,
			tenantId,
			name: 'Etiketten',
			multiple: true,
			role: null,
			position: snapshot.labelGroups.filter((row) => row.tenantId === tenantId).length,
			archived: false,
			...stamp,
		};
		snapshot.labelGroups.push(group);
	}
	const options = snapshot.labels.filter((row) => row.groupId === group.id);
	const name = tag.trim();
	const found = options.find((row) => row.name.toLowerCase() === name.toLowerCase());
	if (found) return found.id;
	const option: ContactLabel = {
		id: makeId() as LabelId,
		tenantId,
		groupId: group.id,
		name,
		color: labelColors[(options.length + 1) % labelColors.length],
		role: null,
		position: options.length,
		archived: false,
		...stamp,
	};
	snapshot.labels.push(option);
	return option.id;
}

/** Demo data saved while the insurer was text: it becomes a link to a company of that name, as migration 0041 does. */
function moveLegacyInsurers(snapshot: Snapshot) {
	const now = new Date().toISOString();
	const stamp = { revision: 1, createdAt: now, updatedAt: now };
	for (const contact of [...snapshot.contacts] as (Contact & { insurer?: string })[]) {
		const name = contact.insurer?.trim();
		delete contact.insurer;
		if (!name) continue;
		let company = snapshot.contacts.find(
			(row) =>
				row.tenantId === contact.tenantId &&
				row.kind === 'company' &&
				row.companyName.toLowerCase() === name.toLowerCase(),
		);
		if (!company) {
			company = {
				id: newId() as ContactId,
				tenantId: contact.tenantId,
				kind: 'company',
				firstName: '',
				lastName: '',
				companyName: name,
				email: '',
				phone: '',
				address: { street: '', houseNumber: '', zip: '', city: '' },
				birthDate: null,
				labels: [],
				notes: '',
				archived: false,
				...stamp,
			};
			snapshot.contacts.push(company);
		}
		const role =
			snapshot.contactRoles.find(
				(entry) => entry.contactId === contact.id && (entry.role === 'patient' || entry.role === 'client'),
			)?.role ?? null;
		snapshot.contactLinks.push({
			id: newId() as ContactLinkId,
			tenantId: contact.tenantId,
			contactId: contact.id,
			linkedId: company.id,
			kind: 'insurer',
			role,
			note: '',
			...stamp,
		});
	}
}

export function emptySnapshot(): Snapshot {
	return Object.fromEntries(tableNames.map((name) => [name, []])) as unknown as Snapshot;
}

/**
 * Local snapshot and table-change subscriptions. The connected workspace caches its authenticated account here.
 */
export class WorkspaceCache {
	#data: Snapshot;
	protected options: Pick<DatabaseOptions, 'seed' | 'storage' | 'localize'>;
	readonly #key: string;
	#listeners = new Set<(table: TableName) => void>();
	#pending = 0;
	#pendingListeners = new Set<(pending: number) => void>();

	constructor(options: Pick<DatabaseOptions, 'seed' | 'storage' | 'localize'>, key = storageKey) {
		this.#key = key;
		this.options = options;
		this.#data = this.#load() ?? options.seed();
		this.#persist();
	}

	get pending() {
		return this.#pending;
	}

	/** Runs one simulated API call. Reads and writes inside `operation` are synchronous and atomic. */
	async request<T>(operation: () => T, changed: readonly TableName[] = []): Promise<T> {
		this.#setPending(this.#pending + 1);
		try {
			await this.beforeRequest(changed);
			const before = changed.length > 0 ? structuredClone(this.#pick(changed)) : null;
			const result = operation();
			if (changed.length > 0) this.#commit(changed, before);
			return structuredClone(result);
		} finally {
			this.#setPending(this.#pending - 1);
		}
	}

	protected async beforeRequest(changed: readonly TableName[]) {
		if (changed.length) throw new MockApiError('validation', this.options.localize('error.ws.unavailable'));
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
		this.#data = this.options.seed();
		this.#persist();
		for (const name of tableNames) this.#emit(name);
	}

	clear() {
		this.#data = emptySnapshot();
		this.options.storage?.removeItem(this.#key);
	}

	export(): Snapshot {
		return structuredClone(this.#data);
	}

	#pick(names: readonly TableName[]) {
		return Object.fromEntries(names.map((name) => [name, this.#data[name]])) as Partial<Snapshot>;
	}

	#commit(changed: readonly TableName[], before: Partial<Snapshot> | null) {
		try {
			this.#persist();
		} catch {
			if (before) for (const name of changed) (this.#data as { [key: string]: unknown })[name] = before[name];
			throw new MockApiError('storage_full', this.options.localize('error.ws.storage_full'));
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
		const raw = this.options.storage?.getItem(this.#key);
		if (!raw) return null;
		try {
			const parsed = JSON.parse(raw) as Partial<Snapshot>;
			const snapshot = emptySnapshot();
			for (const name of tableNames)
				if (Array.isArray(parsed[name])) (snapshot as { [key: string]: unknown })[name] = parsed[name];
			// Saved before contacts had labels, or roles.
			for (const contact of snapshot.contacts) contact.labels ??= [];
			const tagsOf = (contact: Contact) => (contact as Contact & { tags?: string[] }).tags;
			if (Array.isArray(parsed.contactRoles))
				for (const contact of snapshot.contacts) {
					// Roles already moved: only the remaining tags become labels.
					const tags = tagsOf(contact) ?? [];
					contact.labels = [
						...new Set([...contact.labels, ...tags.map((tag) => tagLabel(snapshot, contact.tenantId, tag))]),
					];
				}
			else moveLegacyTags(snapshot, tagsOf).toLabels();
			for (const contact of snapshot.contacts) delete (contact as Contact & { tags?: string[] }).tags;
			if (!Array.isArray(parsed.contactLinks)) moveLegacyInsurers(snapshot);
			for (const campaign of snapshot.campaigns as (Campaign & { audienceTag?: string })[]) {
				campaign.audienceLabels ??= campaign.audienceTag
					? [tagLabel(snapshot, campaign.tenantId, campaign.audienceTag)]
					: [];
				delete campaign.audienceTag;
			}
			for (const form of snapshot.newsletterForms as (MockNewsletterForm & { tags?: string[] })[]) {
				form.labels ??= (form.tags ?? []).map((tag) => tagLabel(snapshot, form.tenantId, tag));
				delete form.tags;
			}
			return snapshot;
		} catch {
			return null;
		}
	}

	#persist() {
		this.options.storage?.setItem(this.#key, JSON.stringify(this.#data));
	}
}

export class MockDatabase extends WorkspaceCache {
	readonly #simulation: DatabaseOptions;
	constructor(options: DatabaseOptions) {
		super(options);
		this.#simulation = options;
	}
	protected override async beforeRequest() {
		const conditions = this.#simulation.conditions();
		const random = this.#simulation.random ?? Math.random;
		const latency = conditions.minLatency + random() * Math.max(conditions.maxLatency - conditions.minLatency, 0);
		await (this.#simulation.sleep ?? defaultSleep)(latency);
		if (conditions.offline) throw new MockApiError('offline', this.options.localize('error.ws.offline'));
		if (random() < conditions.failureRate) throw new MockApiError('internal', this.options.localize('error.internal'));
	}
}

export function stamp<T extends BaseRecord>(
	record: Omit<T, 'revision' | 'createdAt' | 'updatedAt'>,
	now = new Date(),
): T {
	const time = now.toISOString();
	return { ...record, revision: 1, createdAt: time, updatedAt: time } as T;
}
