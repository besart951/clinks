/** Localized errors by the field they belong to. */
export type EntryFields = { [field: string]: string };

export interface EntryEditorSpec<Id extends string, Draft> {
	/** What the form for a new entry starts with. */
	blank: () => Draft;
	/** The errors of a draft; none when it can be saved. */
	check: (draft: Draft) => EntryFields;
	/** Saves the draft as a new entry (`id` is `null`) or on an existing one; `null` when nothing was saved. */
	save: (draft: Draft, id: Id | null) => Promise<unknown>;
}

/** The one form a list of entries has open at a time: for a new entry or for one of the list. */
export class EntryEditor<Id extends string, Draft> {
	/** The entry being edited, `'new'` while one is added, `null` when no form is open. */
	target = $state<Id | 'new' | null>(null);
	draft = $state<Draft>(undefined as Draft);
	fields = $state<EntryFields>({});
	busy = $state(false);
	#onclose: ((saved: boolean) => void) | null = null;
	readonly #spec: EntryEditorSpec<Id, Draft>;

	constructor(spec: EntryEditorSpec<Id, Draft>) {
		this.#spec = spec;
		this.draft = spec.blank();
	}

	add() {
		this.#open('new', this.#spec.blank());
	}

	/** Opens the form for a new entry and tells `onclose` once whether it closed because the entry was saved. */
	addOnce(onclose: (saved: boolean) => void) {
		this.#onclose = onclose;
		this.add();
	}

	edit(id: Id, draft: Draft) {
		this.#open(id, draft);
	}

	close(saved = false) {
		this.target = null;
		this.fields = {};
		const onclose = this.#onclose;
		this.#onclose = null;
		onclose?.(saved);
	}

	/** Takes a field's error away once its value is being corrected. */
	clear(field: string) {
		if (field in this.fields)
			this.fields = Object.fromEntries(Object.entries(this.fields).filter(([key]) => key !== field));
	}

	/** Checks and saves the draft, and closes the form when it was saved. */
	async submit(): Promise<boolean> {
		const target = this.target;
		if (this.busy || target === null) return false;
		const draft = $state.snapshot(this.draft) as Draft;
		this.fields = this.#spec.check(draft);
		if (Object.keys(this.fields).length > 0) return false;
		this.busy = true;
		try {
			if ((await this.#spec.save(draft, target === 'new' ? null : target)) === null) return false;
			this.close(true);
			return true;
		} finally {
			this.busy = false;
		}
	}

	#open(target: Id | 'new', draft: Draft) {
		this.target = target;
		this.draft = draft;
		this.fields = {};
	}
}
