import type { TableChanges } from '../data/table-changes.ts';
import type { TableName } from '../data/snapshot.ts';
import { ApiError } from '../data/api-error.ts';
import { placeholderHold } from './loading.ts';

export type ResourceStatus = 'loading' | 'ready' | 'error' | 'forbidden';

/**
 * Data a screen loads through its repositories. The first load shows a skeleton; later changes to the
 * watched tables reload quietly so every open view stays current.
 */
export class Resource<T> {
	status = $state<ResourceStatus>('loading');
	data = $state.raw<T | null>(null);
	error = $state('');
	#load: () => Promise<T>;
	#tables: readonly TableName[];
	#db: TableChanges;
	#request = 0;
	#initialize: (() => void) | undefined;

	constructor(db: TableChanges, tables: readonly TableName[], load: () => Promise<T>, initialize?: (data: T) => void) {
		this.#db = db;
		this.#tables = tables;
		this.#load = load;
		if (initialize) this.#initialize = () => initialize(this.value);
	}

	get value(): T {
		return this.data as T;
	}

	async reload(quiet = false) {
		const request = ++this.#request;
		const placeholder = !quiet || this.data === null;
		if (placeholder) this.status = 'loading';
		const started = Date.now();
		// A skeleton that has just appeared stays a moment instead of blinking away (see `placeholderHold`).
		const settle = async () => {
			const hold = placeholder ? placeholderHold(Date.now() - started) : 0;
			if (hold > 0) await new Promise((resolve) => setTimeout(resolve, hold));
		};
		try {
			const data = await this.#load();
			await settle();
			if (request !== this.#request) return;
			this.data = data;
			// Only the first accepted response may seed editable fields. Superseded loads and later syncs must not.
			this.#initialize?.();
			this.#initialize = undefined;
			this.status = 'ready';
		} catch (error) {
			await settle();
			if (request !== this.#request) return;
			const forbidden = error instanceof ApiError && ['unauthorized', 'forbidden'].includes(error.code);
			if (quiet && this.data !== null && !forbidden) return;
			this.error = error instanceof ApiError ? error.message : '';
			this.data = null;
			this.status = forbidden ? 'forbidden' : 'error';
		}
	}

	/** Loads now and reloads on changes; returns the cleanup for the component. */
	connect(): () => void {
		void this.reload();
		let scheduled: number | undefined;
		const unsubscribe = this.#db.on((table) => {
			// One local transaction can change many tables. Invalidate an older
			// response immediately, then read the complete batch once.
			if (!this.#tables.includes(table) || scheduled === this.#request) return;
			const revision = ++this.#request;
			scheduled = revision;
			queueMicrotask(() => {
				// A manual reload or disconnect supersedes this request too.
				if (this.#request === revision) void this.reload(true);
			});
		});
		return () => {
			this.#request++;
			unsubscribe();
		};
	}

	/** Shows a local change at once, before the API has confirmed it. */
	patch(update: (current: T) => T) {
		if (this.data !== null) this.data = update(this.data);
	}
}
