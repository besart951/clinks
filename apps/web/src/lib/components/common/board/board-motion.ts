import { tick } from 'svelte';
import { boardCards, cardWithId, type Point } from './board-geometry.ts';

const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';
const spring = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const running = new WeakMap<HTMLElement, Animation>();

function reducedMotion() {
	return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function animate(card: HTMLElement, frames: Keyframe[], duration: number, easing: string) {
	running.get(card)?.cancel();
	running.set(card, card.animate(frames, { duration, easing }));
}

function offset(from: DOMRect, to: DOMRect) {
	return `${from.left - to.left}px ${from.top - to.top}px`;
}

/** Match cards by ID across a render (FLIP). Read visual positions, cancel our own
 * unfinished effects, then measure layout destinations together before any new writes. */
export async function flip(board: HTMLElement, change: () => void, skip: string) {
	const cards = boardCards(board).filter((card) => card.dataset.card !== skip);
	const before = reducedMotion()
		? []
		: cards.map((card) => ({ id: card.dataset.card, rect: card.getBoundingClientRect() }));
	for (const card of cards) running.get(card)?.cancel();
	change();
	await tick();
	if (!before.length || !board.isConnected) return;
	const starts = new Map(before.map(({ id, rect }) => [id, rect]));
	const destinations = boardCards(board).map((card) => ({ card, to: card.getBoundingClientRect() }));
	for (const { card, to } of destinations) {
		const from = starts.get(card.dataset.card);
		if (!from || card.hasAttribute('data-lifted') || (from.left === to.left && from.top === to.top)) continue;
		animate(card, [{ translate: offset(from, to) }, { translate: '0 0' }], 320, ease);
	}
}

export function lift(card: HTMLElement, rect: DOMRect) {
	// Retain the visible position when a second grab interrupts a landing.
	running.get(card)?.cancel();
	Object.assign(card.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
	card.setAttribute('data-lifted', '');
}

export function follow(card: HTMLElement, start: Point, point: Point) {
	card.style.translate = `${point.x - start.x}px ${point.y - start.y}px`;
}

export function release(card: HTMLElement) {
	card.removeAttribute('data-lifted');
	for (const property of ['left', 'top', 'width', 'translate']) card.style.removeProperty(property);
}

export function land(board: HTMLElement, id: string, released: DOMRect) {
	const card = cardWithId(board, id);
	if (!card || card.hasAttribute('data-lifted') || reducedMotion()) return;
	animate(
		card,
		[
			{ translate: offset(released, card.getBoundingClientRect()), scale: 1.03 },
			{ translate: '0 0', scale: 1 },
		],
		300,
		ease,
	);
}

export function focusCard(board: HTMLElement, id: string, created = false) {
	const card = cardWithId(board, id);
	if (!card || !card.isConnected) return false;
	card.scrollIntoView({ block: 'nearest', inline: created ? 'center' : 'nearest', behavior: 'instant' });
	card.querySelector('button')?.focus({ preventScroll: true });
	if (!created && !reducedMotion()) animate(card, [{ scale: 1.04 }, { scale: 1 }], 320, spring);
	return true;
}
