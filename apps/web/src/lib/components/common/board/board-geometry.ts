import type { DropTarget } from './board-layout.ts';

export interface Point {
	x: number;
	y: number;
}

export function boardCards(root: ParentNode) {
	return [...root.querySelectorAll<HTMLElement>('[data-card]')];
}

export function cardWithId(board: HTMLElement, id: string) {
	return boardCards(board).find((card) => card.dataset.card === id);
}

/** Layout midpoints ignore transforms from the animation bringing the other cards into place. */
export function targetAt<Status extends string>(
	board: HTMLElement,
	point: Point,
	statuses: readonly Status[],
): DropTarget<Status> | null {
	const column = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-column]');
	if (!column || !board.contains(column)) return null;
	const status = statuses.find((value) => value === column.dataset.column);
	const list = column.querySelector<HTMLElement>('[data-list]');
	if (status === undefined || !list) return null;
	const y = point.y - list.getBoundingClientRect().top - list.clientTop + list.scrollTop;
	const siblings = boardCards(list).filter((card) => !card.hasAttribute('data-lifted'));
	const next = siblings.findIndex((card) => y < card.offsetTop + card.offsetHeight / 2);
	return { status, index: next === -1 ? siblings.length : next };
}

function speed(at: number, min: number, max: number) {
	const edge = Math.min(56, (max - min) / 2);
	const distance = Math.min(at - min, max - at);
	if (edge <= 0 || distance >= edge) return 0;
	const direction = at < (min + max) / 2 ? -1 : 1;
	return direction * Math.min(24, ((edge - distance) / edge) * 18);
}

/** Use an instantaneous step even on the phone board with smooth scrolling between column tabs. */
export function scrollAtEdges(board: HTMLElement, point: Point, elapsed: number) {
	const bounds = board.getBoundingClientRect();
	const factor = Math.min(3, Math.max(0, elapsed / 16));
	const left = speed(point.x, bounds.left, bounds.right) * factor;
	const top = speed(point.y, 0, innerHeight) * factor;
	if (left) board.scrollBy({ left, behavior: 'instant' });
	if (top) window.scrollBy({ top, behavior: 'instant' });
	return !!(left || top);
}
