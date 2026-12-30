import type { PageKeys } from './page-keys.ts';

export class PageShortcuts {
	/** The "N" shortcut runs the create action of the page that is open. */
	newAction = $state<(() => void) | null>(null);
	/** The keys of the page in front, e.g. a list's (`features/shell/page-keys.ts`). */
	pageKeys = $state.raw<PageKeys | null>(null);
	/** Registers the page's create action for the "N" shortcut; returns the cleanup. */
	registerNewAction(action: () => void): () => void {
		this.newAction = action;
		return () => {
			if (this.newAction === action) this.newAction = null;
		};
	}

	/** Registers the page's keys for the app's key handler and the «?» overview; returns the cleanup. */
	registerPageKeys(keys: PageKeys): () => void {
		this.pageKeys = keys;
		return () => {
			if (this.pageKeys === keys) this.pageKeys = null;
		};
	}
}
