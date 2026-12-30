import { stageDocument, type Transfer } from '../data/documents/transfer.ts';
import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector } from '@powersync/web';
import type { ApiRequests, AccessTokens } from '../data/http.ts';
import { ApiError, type ErrorCode } from '../data/api-error.ts';

/** The API's limit per `/sync/write` (`syncWriteRequest`). */
const maxOpsPerWrite = 500;
const permanentUploadErrors: ReadonlySet<ErrorCode> = new Set(['validation', 'forbidden', 'conflict', 'not_found']);

/**
 * Connects the local database to the CLinks backend: PowerSync downloads with the API's access token,
 * and local writes go up to the API one local transaction at a time.
 */
export class ApiConnector implements PowerSyncBackendConnector {
	readonly #client: ApiRequests & AccessTokens;
	readonly #endpoint: string;
	readonly #onRejected: (message: string) => void;

	readonly #report: (id: string, state: Transfer) => void;
	constructor(
		client: ApiRequests & AccessTokens,
		endpoint: string,
		onRejected: (message: string) => void,
		report: (id: string, state: Transfer) => void = () => {},
	) {
		this.#report = report;
		this.#client = client;
		this.#endpoint = endpoint;
		this.#onRejected = onRejected;
	}

	async fetchCredentials() {
		const token = await this.#client.accessToken();
		return token ? { endpoint: this.#endpoint, token } : null;
	}

	/**
	 * A permanently rejected transaction (invalid, forbidden, conflicting, missing target) is dropped: retrying cannot
	 * fix it, and the next sync puts the server's version back. Auth expiry (401), locks (423), rate limits (429),
	 * offline errors and server errors are kept in the queue and retried by PowerSync.
	 */
	async uploadData(database: AbstractPowerSyncDatabase) {
		for (
			let transaction = await database.getNextCrudTransaction();
			transaction;
			transaction = await database.getNextCrudTransaction()
		) {
			// The API takes at most 500 changes per write. A larger local transaction (bulk inserts) goes up in
			// slices of the queue, each confirmed on its own, so a retry never repeats or drops a slice.
			const slice = transaction.crud.length > maxOpsPerWrite ? await database.getCrudBatch(maxOpsPerWrite) : null;
			if (transaction.crud.length > maxOpsPerWrite && !slice) return;
			const ops = (slice?.crud ?? transaction.crud).map((entry) => ({
				op: entry.op,
				table: entry.table,
				id: entry.id,
				data: entry.opData,
			}));
			const files = ops.filter(
				(entry) =>
					entry.table === 'documents' && entry.op === 'PUT' && String(entry.data?.data_url).startsWith('data:'),
			);
			try {
				for (const entry of files) {
					if (!entry.data) continue;
					const ref = await stageDocument(this.#client, entry.id, entry.data, (state) => this.#report(entry.id, state));
					if (ref) entry.data = { ...entry.data, data_url: ref };
				}
				await this.#client.request('POST', '/sync/write', { ops });
				for (const entry of files) this.#report(entry.id, { stage: 'saved' });
			} catch (error) {
				if (!(error instanceof ApiError) || !permanentUploadErrors.has(error.code)) {
					for (const entry of files) this.#report(entry.id, { stage: 'retry' });
					throw error;
				}
				for (const entry of files) this.#report(entry.id, { stage: 'error', message: error.message });
				this.#onRejected(error.message);
			}
			await (slice ?? transaction).complete();
		}
	}
}
