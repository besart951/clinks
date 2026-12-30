/** Indices always count the other visible cards, never the lifted card or its placeholder. */
export interface DropTarget<Status extends string> {
	status: Status;
	index: number;
}

export interface Card {
	readonly id: string;
}
export interface BoardColumn<Item extends Card, Status extends string> {
	key: Status;
	label: string;
	rows: readonly Item[];
}

export interface Slot<Status extends string> extends DropTarget<Status> {
	height: number;
}

type Entry<Item> = { kind: 'card'; key: string; row: Item } | { kind: 'slot'; key: string; height: number };

export function boardRows<Item extends Card, Status extends string>(
	column: BoardColumn<Item, Status>,
	lifted: string | null,
	slot: Slot<Status> | null,
): Entry<Item>[] {
	const entries: Entry<Item>[] = column.rows.map((row) => ({ kind: 'card', key: row.id, row }));
	if (slot?.status !== column.key) return entries;
	const original = column.rows.findIndex((row) => row.id === lifted);
	const position = original >= 0 && original < slot.index ? slot.index + 1 : slot.index;
	entries.splice(position, 0, { kind: 'slot', key: 'drop-slot', height: slot.height });
	return entries;
}

/** Horizontal moves preserve the row where possible. Time-ordered columns only allow a change of status. */
export function keyboardTarget<Status extends string>(
	columns: readonly BoardColumn<Card, Status>[],
	from: DropTarget<Status>,
	key: string,
	reorder: boolean,
): DropTarget<Status> | null {
	const origin = columns.findIndex((column) => column.key === from.status);
	if (origin < 0 || !columns[origin].rows[from.index]) return null;
	if (key === 'ArrowLeft' || key === 'ArrowRight') {
		const next = columns[origin + (key === 'ArrowLeft' ? -1 : 1)];
		return next ? { status: next.key, index: reorder ? Math.min(from.index, next.rows.length) : 0 } : null;
	}
	if (!reorder || (key !== 'ArrowUp' && key !== 'ArrowDown')) return null;
	const index = from.index + (key === 'ArrowUp' ? -1 : 1);
	return columns[origin].rows[index] ? { status: from.status, index } : null;
}

/** Re-resolve against live, visible rows. A sync can remove or move a card during the gesture. */
export function movableCard<Item extends Card, Status extends string>(
	columns: readonly BoardColumn<Item, Status>[],
	id: string,
	from: Status,
	target: DropTarget<Status>,
	reorder: boolean,
) {
	const source = columns.find((column) => column.key === from);
	const destination = columns.find((column) => column.key === target.status);
	if (!source || !destination) return null;
	const current = source.rows.findIndex((row) => row.id === id);
	const within = from === target.status;
	if (current < 0 || (within && (!reorder || current === target.index))) return null;
	if (target.index < 0 || target.index > destination.rows.length - Number(within)) return null;
	return source.rows[current];
}
