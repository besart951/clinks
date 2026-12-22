import type { MediaLocale, EditorialDetails, EditorialKind, EditorialRecord } from '@clinks/contracts/media-editorial';
import type { MediaScope } from '@clinks/domain/media';

/** The video or playlist open in the editorial form: where it lives, what it is, its draft and its saved record. */
export interface EditorialEntry {
	changed?: () => void;
	scope: MediaScope;
	kind: EditorialKind;
	id: string;
	/** The draft the form starts from (the saved one, or a new entry's). */
	initial: EditorialDetails;
	locale?: MediaLocale;
	/** Null until the entry is saved for the first time. */
	record: EditorialRecord | null;
}

export interface EditorialCard {
	title: string;
	rename: (title: string) => void;
	busy: boolean;
	show: (where: 'access' | 'queue') => Promise<void>;
}
