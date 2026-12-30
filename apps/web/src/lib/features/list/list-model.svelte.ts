import { listPress, pressInput, type OpenOn } from './list-press.ts';
import type { KeyHelp, PageKeys } from '../../state/page-keys.ts';
import { ListActions, type ActionSource, type ListAction } from './list-actions.ts';
import { listHelp, nextRowIndex } from './list-keys.ts';
import { ListSelection } from './list-selection.svelte.ts';

export { printKey } from './list-keys.ts';
export type { ListAction, ListChoice } from './list-actions.ts';

export interface ListOptions<T, Id extends string> extends ActionSource<T, Id> {
	/** The translator, for the shortcut overview and printed key names. */
	t: (key: string) => string;
	/** The list's accessible name, e.g. the mail folder. */
	name: () => string;
	/** The entry's name, for the labels of its checkbox and menus. */
	label: (item: T) => string;
	open: (item: T) => void;
	openOn?: OpenOn;
	/** Starts dragging an entry with the mouse, e.g. onto a folder; omitted: rows do not drag. */
	drag?: (event: DragEvent, item: T) => void;
}

/**
 * Selection and actions of a list, shared by mail, documents and the other lists. It is also the page's keys
 * (`PageKeys`): arrows move, Shift extends, Ctrl+A, Escape and each action's key.
 */
export class ListModel<T, Id extends string = string> implements PageKeys {
	readonly #selection = new ListSelection<Id>();
	readonly #actions: ListActions<T, Id>;
	get actions(): Pick<ListActions<T, Id>, 'forItems' | 'inline' | 'swipe'> {
		return this.#actions;
	}
	get anchor() {
		return this.#selection.anchor;
	}

	/** Rows (a list) or tiles (a grid of cards); the keys and the selection work the same in both. */
	layout = $state<'rows' | 'tiles'>('rows');
	/** Counts moves by key; the list focuses the anchor row on each, so focus and screen readers follow. */
	moved = $state(0);
	readonly #options: ListOptions<T, Id>;

	constructor(options: ListOptions<T, Id>) {
		this.#options = options;
		this.#actions = new ListActions(options);
	}

	get name(): string {
		return this.#options.name();
	}

	get items(): T[] {
		return this.#options.items();
	}

	get openOn(): OpenOn {
		return this.#options.openOn ?? 'click';
	}

	get drag(): ((event: DragEvent, item: T) => void) | undefined {
		return this.#options.drag;
	}

	id(item: T): Id {
		return this.#options.id(item);
	}

	label(item: T): string {
		return this.#options.label(item);
	}

	/** The selected entries still in the list, in list order. */
	readonly selected = $derived.by(() => (this.#selection.empty ? [] : this.items.filter((item) => this.has(item))));
	get many() {
		return (this.#selection.picking && this.selected.length > 0) || this.selected.length > 1;
	}
	has(item: T) {
		return this.#selection.has(this.id(item));
	}

	press(event: MouseEvent, item: T) {
		switch (listPress(pressInput(event, this.#selection.picking, this.openOn))) {
			case 'toggle':
				return this.toggle(item);
			case 'range':
				return this.#selection.replace(this.items.map(this.#options.id), this.id(item));
			case 'mark':
				return this.only(item);
			case 'open':
				this.only(item);
				return this.#options.open(item);
		}
	}

	toggle(item: T) {
		this.#selection.toggle(this.id(item));
	}
	pick(item: T) {
		this.#selection.pick(this.id(item));
	}
	only(item: T) {
		this.#selection.only(this.id(item));
	}
	focusMenu(item: T) {
		if (!this.has(item)) this.only(item);
	}
	selectAll() {
		this.#selection.replace(this.items.map(this.#options.id));
	}
	clear() {
		this.#selection.clear();
	}

	/** The actions for a right-click or the bar: for the selection when the entry is part of it, else the entry. */
	targets(item?: T): T[] {
		if (!item) return this.selected;
		return this.has(item) ? this.selected : [item];
	}

	async run(action: ListAction<T>, items: T[], choiceId?: string) {
		const clear = this.#selection.afterAction(items.map(this.#options.id));
		if (await this.#actions.run(action.id, items, choiceId)) clear();
	}

	/** The app's key handler asks the list first (see `PageKeys`). */
	handle(event: KeyboardEvent): boolean {
		const ctrl = event.ctrlKey || event.metaKey;
		if (ctrl && !event.altKey && event.key.toLowerCase() === 'a') {
			this.selectAll();
			return true;
		}
		if (event.key === 'Escape' && !this.#selection.empty) {
			this.clear();
			return true;
		}
		if (ctrl || event.altKey) return false;
		const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key];
		if (step) return this.#step(step, event.shiftKey);
		if (event.key === 'Home' || event.key === 'End')
			return this.#jump(event.key === 'Home' ? 0 : this.items.length - 1);
		const items = this.selected;
		const action = this.actions
			.forItems(items)
			.find(
				(candidate) => candidate.key && !candidate.choices && candidate.key.toLowerCase() === event.key.toLowerCase(),
			);
		if (!action) return false;
		void this.run(action, items);
		return true;
	}

	help(): KeyHelp[] {
		return listHelp(this.#options.t, this.items.slice(0, 1), this.#options.actions());
	}

	/** One entry further or back: it becomes the marked one (and opens, where a click opens); Shift extends. */
	#step(step: number, extend: boolean): boolean {
		const order = this.items.map((item) => this.id(item));
		if (order.length === 0) return false;
		const index = nextRowIndex(order, this.anchor, step);
		const item = this.items[index];
		if (extend) this.#selection.extend(this.id(item));
		else this.#go(item);
		this.moved++;
		return true;
	}

	#jump(index: number): boolean {
		const item = this.items[index];
		if (!item) return false;
		this.#go(item);
		this.moved++;
		return true;
	}

	#go(item: T) {
		this.only(item);
		if (this.openOn === 'click') this.#options.open(item);
	}
}
