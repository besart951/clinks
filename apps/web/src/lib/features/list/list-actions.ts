import type { Component } from 'svelte';
/** A choice inside an action's submenu, e.g. one folder of «Move to». */
export interface ListChoice {
	id: string;
	label: string;
	icon?: Component;
	run: () => unknown;
}

/**
 * Something to do with one or several entries. One definition feeds every place the action appears: the
 * buttons on a hovered row, the right-click menu, the bar for several selected entries, swiping on a phone and
 * the keyboard.
 */
interface ActionLabel<T> {
	id: string;
	label: (items: T[]) => string;
	icon: (items: T[]) => Component;
	/** Whether the action applies to these entries; omitted: always. */
	when?: (items: T[]) => boolean;
	/** Only for one entry at a time, e.g. rename. */
	single?: boolean;
	destructive?: boolean;
	/** Shown as a button on the hovered row. */
	inline?: boolean;
	/** A toggle that is on for these entries, e.g. starred. */
	pressed?: (items: T[]) => boolean;
	/** How the icon of a pressed toggle looks, e.g. a filled star. */
	pressedClass?: string;
}

// A submenu requires a concrete choice. It has no default command for a swipe or a shortcut.
export type ListAction<T> = ActionLabel<T> &
	(
		| { run: (items: T[]) => unknown; key?: string; choices?: never }
		| { choices: (items: T[]) => ListChoice[]; run?: never; key?: never }
	);

export interface ActionSource<T, Id extends string> {
	items: () => T[];
	/** The reading pane may still be showing an entry outside the current filter. */
	detail?: () => T | null;
	id: (item: T) => Id;
	actions: () => ListAction<T>[];
	swipe?: { start?: string; end?: string };
}

/** Buttons, menus, keyboard and swipe all resolve an action against the same current rows. */
export class ListActions<T, Id extends string> {
	readonly #source: ActionSource<T, Id>;
	readonly #pending = new Map<string, Set<Id>>();

	constructor(source: ActionSource<T, Id>) {
		this.#source = source;
	}

	forItems(items: T[]): ListAction<T>[] {
		if (items.length === 0) return [];
		return this.#source
			.actions()
			.filter((action) => (!action.single || items.length === 1) && (action.when?.(items) ?? true));
	}

	inline(item: T): ListAction<T>[] {
		return this.forItems([item]).filter((action) => action.inline);
	}

	swipe(side: 'start' | 'end', item: T): ListAction<T> | null {
		const id = this.#source.swipe?.[side];
		return this.forItems([item]).find((action) => action.id === id && !action.choices) ?? null;
	}

	async run(actionId: string, requested: readonly T[], choiceId?: string) {
		const { id, items, detail } = this.#source;
		const ids = new Set(requested.map(id));
		if (!ids.size || ids.size !== requested.length) return false;
		const busy = this.#pending.get(actionId) ?? new Set<Id>();
		for (const key of ids) if (busy.has(key)) return false;

		const current = items().filter((item) => ids.has(id(item)));
		if (current.length !== ids.size) {
			const opened = detail?.();
			if (ids.size !== 1 || !opened || !ids.has(id(opened))) return false;
			current.push(opened);
		}
		const action = this.forItems(current).find((candidate) => candidate.id === actionId);
		if (!action) return false;
		const command =
			choiceId === undefined ? action.run : action.choices?.(current).find((choice) => choice.id === choiceId)?.run;
		if (!command) return false;

		this.#pending.set(actionId, busy);
		for (const key of ids) busy.add(key);
		try {
			await command(current);
			return current.length > 1 || !!action.destructive;
		} finally {
			for (const key of ids) busy.delete(key);
			if (!busy.size) this.#pending.delete(actionId);
		}
	}
}
