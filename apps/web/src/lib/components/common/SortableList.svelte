<script lang="ts" generics="T extends object">
	import GripVertical from '@lucide/svelte/icons/grip-vertical';
	import { tick, type Snippet } from 'svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * A vertical list whose rows are reordered by dragging their grip. The grip is also the keyboard path:
	 * Space or Enter picks the row up, the arrow keys move it, Space or Enter drops it and Escape puts it back.
	 * Moves change the array once, on release; the rows travel to their new place (unless reduced motion is on).
	 */
	let {
		items = $bindable(),
		label,
		row,
		class: className = '',
		itemClass = '',
	}: {
		items: T[];
		/** Names the row in the grip's label and in announcements. */
		label: (item: T, index: number) => string;
		row: Snippet<[T, number]>;
		class?: string;
		/** Classes for each row, for example a frame per row instead of dividers on the list. */
		itemClass?: string;
	} = $props();
	const workspace = useWorkspace();
	let list = $state<HTMLOListElement>();
	let drag = $state<{ from: number; pointerId: number; startY: number; dy: number; before: number } | null>(null);
	let grabbed = $state<{ at: number; origin: number } | null>(null);
	let message = $state('');
	let announceTimer: ReturnType<typeof setTimeout> | undefined;
	/** A keyboard move re-inserts the row, which blurs its grip; that blur must not drop the row. */
	let moving = false;

	function announce(text: string) {
		message = '';
		clearTimeout(announceTimer);
		announceTimer = setTimeout(() => (message = text), 150);
	}
	const rows = () => [...(list?.querySelectorAll<HTMLLIElement>(':scope > li') ?? [])];
	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	/** Moves one item, then lets every row travel from where it was (FLIP). */
	async function move(from: number, to: number) {
		if (from === to) return;
		const before = new Map(rows().map((li, i) => [items[i], li.getBoundingClientRect()]));
		const next = items.slice();
		next.splice(to, 0, ...next.splice(from, 1));
		items = next;
		await tick();
		const lis = rows();
		lis[to]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		if (reduced()) return;
		lis.forEach((li, i) => {
			const old = before.get(items[i]);
			if (!old) return;
			const now = li.getBoundingClientRect();
			const dy = old.top - now.top;
			if (dy) li.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], { duration: 200, easing: 'ease-out' });
		});
	}
	const handle = (i: number) => rows()[i]?.querySelector<HTMLButtonElement>('[data-grip]');
	const position = (i: number) => ({ position: i + 1, count: items.length });

	/** The drop spot from layout midpoints: before the first other row whose middle lies below the pointer. */
	function dropSpot(clientY: number) {
		if (!list || !drag) return 0;
		const box = list.getBoundingClientRect();
		const y = Math.min(Math.max(clientY, box.top), box.bottom) - box.top - list.clientTop + list.scrollTop;
		const lis = rows();
		for (let i = 0; i < lis.length; i++) {
			if (i === drag.from) continue;
			if (lis[i].offsetTop + lis[i].offsetHeight / 2 > y) return i;
		}
		return lis.length;
	}
	/** Where the marker line sits, in the list's own coordinates; none for a drop on the row's own place. */
	const marker = $derived.by(() => {
		if (!drag || !list || drag.before === drag.from || drag.before === drag.from + 1) return null;
		const lis = rows();
		const next = lis[drag.before];
		const last = lis[lis.length - 1];
		return next ? next.offsetTop - 1 : last.offsetTop + last.offsetHeight - 1;
	});

	function down(event: PointerEvent, i: number) {
		if (event.button !== 0 || drag) return;
		const grip = event.currentTarget as HTMLElement;
		grip.setPointerCapture(event.pointerId);
		drag = { from: i, pointerId: event.pointerId, startY: event.clientY, dy: 0, before: i };
		document.documentElement.classList.add('is-grabbing');
	}
	function moveTo(event: PointerEvent) {
		if (!drag || event.pointerId !== drag.pointerId) return;
		drag.dy = event.clientY - drag.startY;
		drag.before = dropSpot(event.clientY);
	}
	function end(event: PointerEvent, commit: boolean) {
		if (!drag || event.pointerId !== drag.pointerId) return;
		const { from, before } = drag;
		const to = before > from ? before - 1 : before;
		drag = null;
		document.documentElement.classList.remove('is-grabbing');
		if (commit && to !== from) {
			void move(from, to);
			announce(workspace.t('ui.sortable.moved', { item: label(items[from], from), ...position(to) }));
		}
	}

	async function key(event: KeyboardEvent, i: number) {
		if (drag) {
			if (event.key === 'Escape') {
				drag = null;
				document.documentElement.classList.remove('is-grabbing');
				announce(workspace.t('ui.sortable.cancelled'));
			}
			return;
		}
		if (event.key === ' ' || event.key === 'Enter') {
			event.preventDefault();
			if (grabbed) {
				grabbed = null;
				announce(workspace.t('ui.sortable.dropped', { item: label(items[i], i), ...position(i) }));
			} else {
				grabbed = { at: i, origin: i };
				announce(workspace.t('ui.sortable.grabbed', { item: label(items[i], i) }));
			}
		} else if (grabbed && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
			event.preventDefault();
			const to = i + (event.key === 'ArrowUp' ? -1 : 1);
			if (to < 0 || to >= items.length) return;
			const item = items[i];
			grabbed = { ...grabbed, at: to };
			moving = true;
			await move(i, to);
			handle(to)?.focus({ preventScroll: true });
			moving = false;
			announce(workspace.t('ui.sortable.moved', { item: label(item, to), ...position(to) }));
		} else if (grabbed && event.key === 'Escape') {
			event.preventDefault();
			const { at, origin } = grabbed;
			grabbed = null;
			moving = true;
			await move(at, origin);
			handle(origin)?.focus({ preventScroll: true });
			moving = false;
			announce(workspace.t('ui.sortable.cancelled'));
		}
	}
</script>

<ol
	bind:this={list}
	class="sortable relative grid min-w-0 {className}"
	data-drop={marker !== null ? '' : undefined}
	style:--drop-y={marker !== null ? marker + 'px' : undefined}
>
	{#each items as item, i (item)}
		{@const lifted = drag?.from === i}
		<li
			class="reveal-scope group/row relative min-w-0 {itemClass ||
				'bg-card'} has-[[data-grip]:focus-visible]:ring-ring/50 has-[[data-grip]:focus-visible]:z-10 has-[[data-grip]:focus-visible]:ring-[3px] {lifted ||
			grabbed?.at === i
				? 'z-20 shadow-lg'
				: ''} {lifted ? 'scale-[1.01]' : ''}"
			style:translate={lifted && drag ? `0 ${drag.dy}px` : undefined}
		>
			<div class="grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-1">
				<button
					type="button"
					data-grip
					class="text-muted-foreground hover:bg-muted focus-visible:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground grid h-9 w-6 cursor-grab touch-none select-none place-items-center rounded-md opacity-40 group-hover/row:opacity-100 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none aria-pressed:opacity-100"
					aria-label={workspace.t('ui.sortable.handle', { item: label(item, i) })}
					aria-pressed={grabbed?.at === i}
					onpointerdown={(e) => down(e, i)}
					onpointermove={moveTo}
					onpointerup={(e) => end(e, true)}
					onpointercancel={(e) => end(e, false)}
					onlostpointercapture={(e) => end(e, false)}
					onkeydown={(e) => key(e, i)}
					onblur={() => {
						if (!moving && grabbed?.at === i) grabbed = null;
					}}
				>
					<GripVertical class="size-4" aria-hidden="true" />
				</button>
				{@render row(item, i)}
			</div>
		</li>
	{/each}
</ol>
<span class="sr-only" role="status" aria-live="polite">{message}</span>
