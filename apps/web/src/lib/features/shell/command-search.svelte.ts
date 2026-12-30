export interface CommandEntry {
	id: string;
	group: 'actions' | 'pages' | 'contacts' | 'appointments' | 'invoices' | 'tasks' | 'mails';
	label: string;
	detail: string;
	path: string;
	/** Opens a create sheet on the current page instead of going to `path`. */
	create?: 'appointment' | 'task' | 'mail';
}

export type CommandSource = () => Promise<CommandEntry[]> | CommandEntry[];

/** Only the latest opening of the palette may publish results. A failed
 * collection has no effect on available actions or other collections. */
export class CommandSearch {
	entries = $state.raw<CommandEntry[]>([]);
	loading = $state(false);
	#request = 0;
	readonly #sources: readonly CommandSource[];

	constructor(sources: readonly CommandSource[]) {
		this.#sources = sources;
	}

	clear() {
		this.#request++;
		this.entries = [];
		this.loading = false;
	}

	async load() {
		const request = ++this.#request;
		this.entries = [];
		this.loading = true;
		const results = await Promise.allSettled(this.#sources.map(async (source) => source()));
		if (request !== this.#request) return;
		this.entries = results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
		this.loading = false;
	}
}
