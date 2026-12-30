import { SvelteSet } from 'svelte/reactivity';
import { rangeBetween } from './list-press.ts';

/** A long press starts multi-select. A Shift press uses the last clicked entry as its anchor. */
export class ListSelection<Id extends string> {
	readonly #ids = new SvelteSet<Id>();
	#version = 0;
	anchor = $state<Id | null>(null);
	picking = $state(false);

	get empty() {
		return this.#ids.size === 0;
	}
	has(id: Id) {
		return this.#ids.has(id);
	}

	toggle(id: Id) {
		this.#version++;
		if (this.has(id)) this.#ids.delete(id);
		else this.#ids.add(id);
		this.anchor = id;
		if (this.empty) this.picking = false;
	}

	pick(id: Id) {
		this.picking = true;
		this.extend(id);
	}

	extend(id: Id) {
		this.#version++;
		this.anchor = id;
		this.#ids.add(id);
	}

	only(id: Id) {
		this.clear();
		this.extend(id);
	}

	replace(order: readonly Id[], target?: Id) {
		const range = target === undefined ? order : rangeBetween(order, this.anchor, target);
		this.clear();
		for (const id of range) this.#ids.add(id);
	}

	clear() {
		this.#version++;
		this.#ids.clear();
		this.picking = false;
	}

	/** Forget only the rows acted on, and only in the selection that launched the action. */
	afterAction(ids: readonly Id[]) {
		const version = this.#version;
		return () => {
			if (this.#version !== version) return;
			for (const id of ids) this.#ids.delete(id);
			if (this.empty) this.picking = false;
		};
	}
}
