import type { Point } from './board-geometry.ts';

interface PointerHost {
	canStart(): boolean;
	lift(card: HTMLElement, start: Point): boolean;
	move(point: Point): void;
	finish(end: Point | null): void;
}

const mouseThreshold = 5;
const touchHold = 280;
const touchSlop = 8;

function point(event: PointerEvent) {
	return { x: event.clientX, y: event.clientY };
}

interface Press {
	move(point: Point): void;
	end(at: Point | null): void;
	armed(): boolean;
}

/** Keep implicit capture on a touched button until the press turns into a drag. */
function watchPointer(board: HTMLElement, event: PointerEvent, press: Press, signal: AbortSignal) {
	const same = (next: PointerEvent) => event.pointerId === next.pointerId;
	function move(next: PointerEvent) {
		if (same(next)) press.move(point(next));
	}
	function release(up: PointerEvent) {
		if (same(up)) press.end(point(up));
	}
	function cancel(lost: PointerEvent) {
		if (same(lost)) press.end(null);
	}
	function escape(key: KeyboardEvent) {
		if (key.key !== 'Escape') return;
		key.preventDefault();
		key.stopPropagation();
		press.end(null);
	}
	window.addEventListener('pointermove', move, { signal });
	window.addEventListener('pointerup', release, { signal });
	window.addEventListener('pointercancel', cancel, { signal });
	// Moving implicit capture from a touched button to its board also bubbles here.
	board.addEventListener(
		'lostpointercapture',
		(lost) => {
			if (lost.target === board) cancel(lost);
		},
		{ signal },
	);
	window.addEventListener('blur', () => press.end(null), { signal });
	window.addEventListener('keydown', escape, { signal, capture: true });
	if (event.pointerType !== 'mouse')
		document.addEventListener(
			'touchmove',
			(move) => {
				if (press.armed() && move.cancelable) move.preventDefault();
			},
			{ signal, passive: false },
		);
}

/** Only watch the window during a press. A touch can turn into native scrolling until armed. */
function observe(
	board: HTMLElement,
	card: HTMLElement,
	event: PointerEvent,
	host: PointerHost,
	done: (dragged: boolean) => void,
) {
	const stop = new AbortController();
	const start = point(event);
	const { pointerId } = event;
	const touch = event.pointerType !== 'mouse';
	let armed = !touch;
	let dragging = false;
	const timer = touch
		? setTimeout(() => {
				armed = true;
				card.setAttribute('data-armed', '');
				navigator.vibrate?.(8);
			}, touchHold)
		: undefined;

	function end(at: Point | null) {
		stop.abort();
		done(dragging);
		clearTimeout(timer);
		card.removeAttribute('data-armed');
		if (!dragging) return;
		if (board.hasPointerCapture(pointerId)) board.releasePointerCapture(pointerId);
		document.documentElement.removeAttribute('data-board-dragging');
		host.finish(at);
	}
	function move(at: Point) {
		if (dragging) return host.move(at);
		const distance = Math.abs(at.x - start.x) + Math.abs(at.y - start.y);
		if (!armed) {
			if (distance > touchSlop) end(null);
			return;
		}
		if (!touch && distance < mouseThreshold) return;
		card.removeAttribute('data-armed');
		if (!card.isConnected || !host.canStart() || !host.lift(card, start)) return end(null);
		dragging = true;
		try {
			board.setPointerCapture(pointerId);
		} catch {
			// A release can reach the browser before a queued move is dispatched.
			return end(null);
		}
		document.documentElement.setAttribute('data-board-dragging', '');
		host.move(at);
	}
	watchPointer(board, event, { move, end, armed: () => armed }, stop.signal);
	return () => end(null);
}

export function attachPointer(board: HTMLElement, host: PointerHost) {
	const events = new AbortController();
	const { signal } = events;
	let cancel: (() => void) | null = null;
	let suppressClick = false;

	function press(event: PointerEvent) {
		if (!cancel) suppressClick = false;
		if (cancel || event.button !== 0 || !event.isPrimary || !host.canStart()) return;
		if (!(event.target instanceof Element) || event.target.closest('[data-no-drag]')) return;
		const card = event.target.closest<HTMLElement>('[data-card]');
		if (!card || !board.contains(card)) return;
		cancel = observe(board, card, event, host, (dragged) => {
			cancel = null;
			suppressClick = dragged;
		});
	}

	board.addEventListener('pointerdown', press, { signal });
	board.addEventListener(
		'click',
		(event) => {
			if (!suppressClick || !event.detail) return;
			suppressClick = false;
			event.preventDefault();
			event.stopPropagation();
		},
		{ signal, capture: true },
	);
	board.addEventListener(
		'contextmenu',
		(event) => {
			if (event.target instanceof Element && event.target.closest('[data-card]')) event.preventDefault();
		},
		{ signal },
	);
	return () => {
		cancel?.();
		events.abort();
	};
}
