export interface ActionContext {
	readonly session: { readonly scopeVersion: number };
	message(error: unknown): string;
}

/** One pending operation per mounted detail view. Only that view may apply the result. */
export class InlineAction {
	busy = $state(false);
	error = $state('');
	#disposed = false;
	readonly #version: number;

	constructor(private readonly source: ActionContext) {
		this.#version = source.session.scopeVersion;
	}

	get active() {
		return !this.#disposed && this.#version === this.source.session.scopeVersion;
	}

	async run<T>(work: () => Promise<T>, accept: (value: T) => void | Promise<void>) {
		if (this.busy || !this.active) return;
		this.busy = true;
		this.error = '';
		try {
			const result = await work();
			if (this.active) await accept(result);
		} catch (error) {
			if (this.active) this.error = this.source.message(error);
		} finally {
			this.busy = false;
		}
	}

	dispose() {
		this.#disposed = true;
	}
}
