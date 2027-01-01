import type { Repository } from '@clinks/contracts/repository';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import type { MyVisits } from '@clinks/domain/care';
import { syncedTables, type SyncedTableName } from '@clinks/sync-schema/tables';
import { checkContactRoles } from '../data/collections/party-access.ts';
import type { SaveContact } from '../data/contact-write.ts';
import { type TableName, type Tables, type TableTransaction } from '../data/database.ts';
import type { RemoveFolder } from '../data/documents/folders.ts';
import { prepareExpenseReceipt, type SaveExpenseReceipt } from '../data/finance/expense-receipt.ts';
import { type RequestContext } from '../data/repository.ts';
import type { Person, TableRow, WorkspaceTables } from '../data/workspace-tables.ts';
import { workspaceTable, type WorkspaceTable } from '../data/workspace-tables.ts';
import { demoPeople } from './account/people.ts';
import { demoFolderRemoval } from './documents/folders.ts';
import { TenantRepository, type RepositoryConfig } from './repository.ts';
import type { DemoRuleMap, DemoRules } from './rules.ts';
import { demoVisits } from './spitex/my-visits.ts';

/** The workspace's tables in the browser: the demo's database, with the server's rules played along. */
export class DemoWorkspaceTables implements WorkspaceTables {
	readonly #db: TableTransaction;
	readonly removeFolder: RemoveFolder;
	readonly #context: RequestContext;
	readonly #rules: DemoRuleMap;
	readonly audit: Pick<Repository<Tables['audit']>, 'list'>;

	constructor(db: TableTransaction, context: RequestContext, rules: DemoRuleMap) {
		this.#db = db;
		this.removeFolder = demoFolderRemoval(db, context);
		this.#context = context;
		this.#rules = rules;
		this.audit = new TenantRepository<'audit'>(db, context, {
			table: 'audit',
			read: 'audit.read',
			write: 'audit.read',
		});
	}

	repository<Name extends SyncedTableName>(
		table: Name,
		visible?: (row: TableRow<Name>) => boolean,
	): TenantRepository<WorkspaceTable<Name>> {
		const rules = (this.#rules[table] ?? {}) as DemoRules<Name>;
		const { label, allows, keeps, check, after } = rules;
		const hidden = rules.visible;
		const { read, write, audit } = syncedTables[table];
		const config: RepositoryConfig<WorkspaceTable<Name>> = {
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

	readonly saveContact: SaveContact = (change) => {
		const parties = this.repository('parties');
		const writes = change.prepare<{ tables: readonly TableName[]; apply(): unknown }>({
			parties,
			people: this.repository('party_people'),
			organisations: this.repository('party_organizations'),
			points: this.repository('party_contact_points'),
			addresses: this.repository('party_addresses'),
			roles: this.repository('party_roles'),
			links: this.repository('party_links'),
			referrers: this.repository('referrer_facets'),
		});
		const current = parties.prepareGet(change.id);
		return this.#db.request(() => {
			checkContactRoles(this.#context, change);
			for (const write of writes) write.apply();
			return current();
		}, [...new Set(writes.flatMap((write) => write.tables))]);
	};

	readonly saveExpenseReceipt: SaveExpenseReceipt = (change) => {
		const { receipt, entry } = prepareExpenseReceipt(change, this.repository('documents'), this.repository('expenses'));
		return this.#db.request(() => {
			receipt.apply();
			return entry.apply();
		}, [...new Set([...receipt.tables, ...entry.tables])]);
	};

	async exportTenantData(accountData: Record<string, unknown[]>) {
		return accountData;
	}

	myVisits(): Promise<MyVisits> {
		return demoVisits(this.#db, this.#context);
	}
	people(): Promise<Person[]> {
		return demoPeople(this.#db, this.#context);
	}
}
