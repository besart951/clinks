/** How a value appears: editable, as plain text (no edit affordance), or not at all (`fieldMode` decides). */
export type FieldMode = 'edit' | 'readonly' | 'hidden';

export type InlineFieldKind =
	| 'text'
	| 'email'
	| 'date'
	| 'number'
	| 'textarea'
	| 'select'
	| 'masked'
	| 'group'
	// Formatted values, edited with the same rules as the matching form inputs (`AhvInput`, `PhoneInput` …).
	| 'ahv'
	| 'phone'
	| 'money'
	| 'percent'
	| 'iban'
	| 'gln'
	| 'zsr';

/** One input of a `group` field, e.g. the house number of an address. */
export interface InlinePart {
	key: string;
	label: string;
	value: string;
	/** A short input, such as a house number or postal code. */
	narrow?: boolean;
	autocomplete?: AutoFill;
	inputmode?: 'numeric' | 'text';
	/** Values this part can take given the other parts, e.g. the places of the typed postal code. */
	suggest?: (draft: Record<string, string>) => InlineSuggestions | null;
	/** While what `suggest` draws on is still loading: the promise of it; `null` once it is there. */
	loading?: () => Promise<unknown> | null;
}

/** Choices offered for one part of a group, under a name such as «Orte zu 3900». */
export interface InlineSuggestions {
	label: string;
	options: readonly string[];
}

/**
 * What a suggested part becomes after the parts it depends on changed: the only suggestion, or empty when it still
 * holds an earlier suggestion that the new choices exclude (the person then chooses). `null` leaves it alone, also
 * when the person typed it or nothing is known about the new value.
 */
export function suggestedValue(
	options: readonly string[] | null | undefined,
	current: string,
	previous: string | null,
): string | null {
	const value = current.trim();
	if (!options?.length || (value !== '' && value !== previous)) return null;
	if (options.length === 1) return options[0];
	return value !== '' && !options.includes(value) ? '' : null;
}

/** A `group` field's value: its parts as one JSON object, so it edits and saves as one unit. */
export function groupValue(parts: InlinePart[]): string {
	return JSON.stringify(Object.fromEntries(parts.map((part) => [part.key, part.value])));
}

export function readGroup(value: string): Record<string, string> {
	try {
		const parsed: unknown = JSON.parse(value);
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
	} catch {
		return {};
	}
}

export interface InlineOption {
	detail?: string;
	value: string;
	label: string;
}

/** One attribute row: label left, value right, click the value to edit it in place. */
export interface InlineFieldSpec {
	key: string;
	label: string;
	value: string;
	kind?: InlineFieldKind;
	/** Shown instead of the raw value when not editing (formatted date, option label …). */
	display?: string;
	/** Muted suffix after the display value, e.g. the age after a birth date. */
	hint?: string;
	/** A place to open in a map next to the value, e.g. an address. */
	place?: string;
	/** An address to write to, with an icon next to the value. */
	mail?: string;
	/** Read on demand, so permission changes take effect before copying. */
	copyValue?: () => string | undefined;
	contactLink?: { href: string; website: boolean };
	options?: InlineOption[];
	/** Show the searchable picker for large or dynamic option lists. */
	searchable?: boolean;
	/** The inputs of a `group` field; its `value` is `groupValue(parts)` and `display` the formatted whole. */
	parts?: InlinePart[];
	mono?: boolean;
	/** `edit` by default; `readonly` shows the value as text, `hidden` leaves the row out. */
	mode?: FieldMode;
	/** Optional fields can be removed again and are offered under "Feld hinzufügen". */
	removable?: boolean;
	validate?: (value: string) => string | null;
}

export type InlineSave = (value: string) => unknown;

/** Edit state of one in-place field: Enter or blur saves, Escape restores. */
export class InlineEditor {
	editing = $state(false);
	draft = $state('');
	saving = $state(false);
	error = $state<string | null>(null);
	#initial = '';
	#session = 0;
	#save: InlineSave;
	#validate: ((value: string) => string | null) | undefined;
	#normalize: (value: string) => string;

	/** `normalize` brings the draft into its stored form before it is compared and validated, e.g. «079…» → «+41 79…». */
	constructor(
		save: InlineSave,
		validate?: (value: string) => string | null,
		normalize: (value: string) => string = (value) => value,
	) {
		this.#save = save;
		this.#validate = validate;
		this.#normalize = normalize;
	}

	get dirty() {
		return this.draft !== this.#initial;
	}

	start(value: string) {
		if (this.editing) return;
		this.#session++;
		this.#initial = value;
		this.draft = value;
		this.error = null;
		this.editing = true;
	}

	cancel() {
		this.draft = this.#initial;
		this.error = null;
		this.editing = false;
	}

	/** Saves the draft; stays in edit mode when validation or the save fails. */
	async commit(): Promise<boolean> {
		if (!this.editing || this.saving) return false;
		const value = this.#normalize(this.draft.trim());
		this.draft = value;
		if (value === this.#normalize(this.#initial.trim())) {
			this.cancel();
			return true;
		}
		const problem = this.#validate?.(value) ?? null;
		if (problem) {
			this.error = problem;
			return false;
		}
		this.error = null;
		const session = this.#session;
		this.saving = true;
		try {
			const result = await this.#save(value);
			if (result === false || result === null || session !== this.#session || !this.editing) return false;
			this.#initial = value;
			// A slow write must not close an editor containing a newer draft.
			if (this.draft !== value) return false;
			this.editing = false;
			return true;
		} finally {
			this.saving = false;
		}
	}

	/** Keyboard contract shared by all inline inputs. */
	keydown(event: KeyboardEvent, multiline = false) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			this.cancel();
		} else if (event.key === 'Enter' && (!multiline || event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			void this.commit();
		}
	}
}

/** Masks all but the last characters of identifiers such as AHV or IBAN numbers. */
export function maskValue(value: string, visible = 2): string {
	let seen = 0;
	return [...value]
		.reverse()
		.map((character) => {
			if (!/[0-9a-z]/i.test(character)) return character;
			seen += 1;
			return seen <= visible ? character : '•';
		})
		.reverse()
		.join('');
}
