import {
	type BoardColumn,
	type Card,
	type DropTarget,
	type Slot,
	movableCard,
	keyboardTarget,
} from './board-layout.ts';
import { scrollAtEdges, targetAt, type Point } from './board-geometry.ts';
import { flip, focusCard, follow, land, lift, release } from './board-motion.ts';
import { attachPointer } from './board-pointer.ts';

interface BoardHost<Item extends Card, Status extends string> {
	canWrite(): boolean;
	columns(): readonly BoardColumn<Item, Status>[];
	reorder(): boolean;
	/** Apply the new position synchronously so the next render includes the move. */
	move(row: Item, target: DropTarget<Status>): boolean;
}

interface Drag<Status extends string> {
	id: string;
	card: HTMLElement;
	start: Point;
	point: Point;
	from: Status;
	height: number;
	frame?: number;
}

export class BoardDrag<Item extends Card, Status extends string> {
	liftedId = $state<string | null>(null);
	target = $state<Slot<Status> | null>(null);
	bumped = $state<Status | null>(null);
	#timer?: ReturnType<typeof setTimeout>;
	#host: BoardHost<Item, Status>;
	#drag: Drag<Status> | null = null;

	constructor(host: BoardHost<Item, Status>) {
		this.#host = host;
	}

	attach(board: HTMLElement) {
		const detach = attachPointer(board, {
			canStart: () => this.#host.canWrite(),
			lift: (card, start) => this.#lift(board, card, start),
			move: (point) => {
				const drag = this.#drag;
				if (!drag) return;
				drag.point = point;
				follow(drag.card, drag.start, point);
				this.#retarget(board, drag);
			},
			finish: (at) => void this.#finish(board, at),
		});
		return () => {
			clearTimeout(this.#timer);
			detach();
		};
	}

	/** Both inputs commit through the same checks, including permission changes during a drag. */
	#commit(id: string, from: Status, target: DropTarget<Status> | null) {
		if (!target || !this.#host.canWrite()) return false;
		const row = movableCard(this.#host.columns(), id, from, target, this.#host.reorder());
		if (!row || !this.#host.move(row, target)) return false;
		if (from !== target.status) {
			this.bumped = target.status;
			clearTimeout(this.#timer);
			this.#timer = setTimeout(() => (this.bumped = null), 320);
		}
		return true;
	}

	async key(board: HTMLElement, event: KeyboardEvent, column: BoardColumn<Item, Status>, row: Item) {
		if (!event.altKey || this.#drag || !this.#host.canWrite()) return;
		const from = { status: column.key, index: column.rows.indexOf(row) };
		const target = keyboardTarget(this.#host.columns(), from, event.key, this.#host.reorder());
		if (!target) return;
		event.preventDefault();
		let moved = false;
		await flip(
			board,
			() => {
				moved = this.#commit(row.id, column.key, target);
			},
			row.id,
		);
		if (moved && !this.#drag) focusCard(board, row.id);
	}

	#lift(board: HTMLElement, card: HTMLElement, start: Point) {
		const id = card.dataset.card;
		const origin = this.#host
			.columns()
			.find((column) => column.key === card.closest<HTMLElement>('[data-column]')?.dataset.column);
		if (!id || !origin) return false;
		const rect = card.getBoundingClientRect();
		const drag: Drag<Status> = { id, card, from: origin.key, height: rect.height, start, point: start };
		this.#drag = drag;
		this.liftedId = id;
		lift(card, rect);
		let last = performance.now();
		const step = (now: number) => {
			if (this.#drag !== drag) return;
			if (scrollAtEdges(board, drag.point, now - last)) this.#retarget(board, drag);
			last = now;
			drag.frame = requestAnimationFrame(step);
		};
		drag.frame = requestAnimationFrame(step);
		return true;
	}

	#targetAt(board: HTMLElement, point: Point) {
		return targetAt(
			board,
			point,
			this.#host.columns().map((column) => column.key),
		);
	}

	#retarget(board: HTMLElement, drag: Drag<Status>) {
		const next = this.#targetAt(board, drag.point);
		if (next?.status === this.target?.status && next?.index === this.target?.index) return;
		void flip(
			board,
			() => {
				this.target = next ? { ...next, height: drag.height } : null;
			},
			drag.id,
		);
	}

	async #finish(board: HTMLElement, at: Point | null) {
		const drag = this.#drag;
		if (!drag) return;
		this.#drag = null;
		if (drag.frame !== undefined) cancelAnimationFrame(drag.frame);
		// Resolve at release too: a fast gesture may have had just one pointermove.
		const target = at && board.contains(drag.card) ? this.#targetAt(board, at) : null;
		const released = drag.card.getBoundingClientRect();
		await flip(
			board,
			() => {
				release(drag.card);
				this.liftedId = null;
				this.target = null;
				this.#commit(drag.id, drag.from, target);
			},
			drag.id,
		);
		if (!this.#drag && board.isConnected) land(board, drag.id, released);
	}
}
