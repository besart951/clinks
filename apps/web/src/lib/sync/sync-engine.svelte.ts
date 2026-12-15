import { SvelteMap } from 'svelte/reactivity';
import type { Transfer } from '../data/document-transfer.ts';
import type { AbstractPowerSyncDatabase, SyncStatus } from '@powersync/web';
import { recordToRow } from '@clinks/sync-schema/mapping';
import { localTableNames, type LocalTableName, type SyncedTableName } from '@clinks/sync-schema/tables';
import { ApiError } from '../data/api-error.ts';
import type { ApiClient } from '../data/api-client.ts';
import type { SyncScope } from '@clinks/domain/sync-demand';
import { WorkspaceSubscriptions } from './subscriptions.ts';
import { ApiConnector } from './connector.ts';

const databaseFile = 'clinks.db';

/**
 * The synced local database (SQLite in the browser). It is opened on first use, so the PowerSync code
 * only loads when the app runs against the real backend, and wiped on sign-out.
 */
export class SyncEngine {
	readonly transfers = new SvelteMap<string, Transfer>();
	connected = $state(false);
	uploading = $state(false);
	downloading = $state(false);
	lastSyncedAt = $state<Date | null>(null);
	pendingWrites = $state(0);
	error = $state<string | null>(null);

	readonly #subscriptions = import.meta.env.VITE_SYNC_PROFILE === 'role' ? new WorkspaceSubscriptions() : null;
	#started = false;
	readonly #client: ApiClient;
	readonly #endpoint: string;
	readonly #changed: (table: LocalTableName) => void;
	readonly #rejected: (message: string) => void;
	#database: Promise<AbstractPowerSyncDatabase> | null = null;

	constructor(
		client: ApiClient,
		endpoint: string,
		events: { changed: (table: LocalTableName) => void; rejected: (message: string) => void },
	) {
		this.#client = client;
		this.#endpoint = endpoint;
		this.#changed = events.changed;
		this.#rejected = events.rejected;
	}

	database(): Promise<AbstractPowerSyncDatabase> {
		this.#database ??= this.#open().catch((error: unknown) => {
			this.#database = null;
			throw error;
		});
		return this.#database;
	}

	/** Starts syncing with the current access token (and so the current tenant). */
	async connect(scope: SyncScope | null) {
		if (typeof navigator !== 'undefined' && navigator.storage?.persist)
			void navigator.storage.persist().catch(() => false);
		const database = await this.database();
		await this.#subscriptions?.select(database, scope);
		await database.connect(
			new ApiConnector(this.#client, this.#endpoint, this.#rejected, (id, state) => {
				this.transfers.set(id, state);
				if (this.transfers.size > 200) this.transfers.delete(this.transfers.keys().next().value!);
			}),
			this.#subscriptions ? { includeDefaultStreams: false, params: { watch_access: '1' } } : undefined,
		);
		this.#started = true;
	}

	async updateScope(scope: SyncScope | null) {
		if (this.#started && this.#subscriptions) await this.#subscriptions.select(await this.database(), scope);
	}

	/** After a tenant switch the streams follow the new token. */
	async reconnect(scope: SyncScope | null) {
		const database = await this.database();
		this.#started = false;
		await database.disconnect();
		await this.connect(scope);
	}

	/** Live count of local writes waiting for upload (also refreshes reactive `pendingWrites`). */
	async pendingCount(): Promise<number> {
		const database = await this.database();
		await this.#countPending(database);
		return this.pendingWrites;
	}

	/**
	 * Resolves once local writes are uploaded, rejects after `timeoutMs`: a REST step that reads what was just
	 * saved locally, such as sending a campaign to review, goes after the upload.
	 */
	async uploaded(timeoutMs = 15_000) {
		const until = Date.now() + timeoutMs;
		while ((await this.pendingCount()) > 0) {
			if (Date.now() >= until) throw this.#client.localError('error.ws.sync.pending_upload');
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
	}

	/** Writes records in one local transaction (uploaded as one), e.g. demo data at onboarding. */
	async insert(table: SyncedTableName, records: readonly { id: string }[]) {
		if (records.length === 0) return;
		const database = await this.database();
		await database.writeTransaction(async (transaction) => {
			for (const record of records) {
				const row = recordToRow(table, record as { id: string; [field: string]: unknown });
				const columns = ['id', ...Object.keys(row)];
				await transaction.execute(
					`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
					[record.id, ...Object.values(row)],
				);
			}
		});
	}

	/** Signs the device out of sync and deletes every synced row from it. */
	async clear() {
		const database = await this.database();
		this.#started = false;
		await database.disconnectAndClear();
		await this.#subscriptions?.select(database, null);
		this.connected = false;
		this.uploading = false;
		this.downloading = false;
		this.error = null;
		this.pendingWrites = 0;
		this.lastSyncedAt = null;
	}

	reportImportError(error: unknown) {
		if (error instanceof ApiError) this.#rejected(error.message);
		else throw error;
	}

	async #open(): Promise<AbstractPowerSyncDatabase> {
		const [{ PowerSyncDatabase }, { powerSyncSchema }] = await Promise.all([
			import('@powersync/web'),
			import('@clinks/sync-schema/powersync-schema.generated'),
		]);
		const database = new PowerSyncDatabase({ schema: powerSyncSchema, database: { dbFilename: databaseFile } });
		try {
			await database.init();
			await this.#countPending(database);
		} catch (error) {
			await database.close();
			throw error;
		}
		database.registerListener({ statusChanged: (status) => void this.#status(database, status) });
		database.onChange(
			{
				onChange: (event) => {
					// Synced rows land in PowerSync's internal tables (ps_data__contacts); local writes in the views.
					const tables = new Set(event.changedTables.map((table) => table.replace(/^ps_data(_local)?__/, '')));
					for (const table of localTableNames) {
						if (table === 'sync_access' && (!this.#subscriptions || !this.#started)) continue;
						if (tables.has(table)) this.#changed(table);
					}
					void this.#countPending(database);
				},
			},
			{ tables: localTableNames, throttleMs: 50 },
		);
		return database;
	}

	async #status(database: AbstractPowerSyncDatabase, status: SyncStatus) {
		this.connected = status.connected;
		this.uploading = status.dataFlowStatus.uploading ?? false;
		this.downloading = status.dataFlowStatus.downloading ?? false;
		this.lastSyncedAt = status.lastSyncedAt ?? this.lastSyncedAt;
		const error = status.dataFlowStatus.downloadError ?? status.dataFlowStatus.uploadError;
		this.error = error ? error.message : null;
		await this.#countPending(database);
	}

	async #countPending(database: AbstractPowerSyncDatabase) {
		this.pendingWrites = (await database.getUploadQueueStats()).count;
	}
}
