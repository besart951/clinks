<script lang="ts" generics="Item extends Card, Status extends string">
	import { onDestroy, type Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ChipChoice from '../ChipChoice.svelte';
	import { BoardDrag } from './board-drag.svelte';
	import { type BoardColumn, type Card, type DropTarget, boardRows } from './board-layout';
	import { focusCard } from './board-motion';
	import './board.css';

	let {
		model,
		presentation,
		children,
		action,
		footer,
	}: {
		model: {
			columns: readonly BoardColumn<Item, Status>[];
			canWrite: boolean;
			reorder?: boolean;
			open: (item: Item) => void;
			/** Return the announcement of the new position, or null for a rejected change. */
			move: (item: Item, target: DropTarget<Status>) => string | null;
		};
		presentation: { label: string; hint: string; cardLayout?: string };
		children: Snippet<[Item]>;
		action?: Snippet<[Status, number]>;
		footer?: Snippet<[Status, number]>;
	} = $props();
	let { columns, canWrite, reorder = false } = $derived(model);
	let { label, hint, cardLayout = 'block' } = $derived(presentation);
	const id = $props.id();
	const wide = new MediaQuery('min-width: 48rem');
	let board: HTMLElement;
	let chips = $state<HTMLElement>();
	let current = $state(0);
	let announcement = $state('');
	let announceTimer: ReturnType<typeof setTimeout>;
	onDestroy(() => clearTimeout(announceTimer));

	const drag = new BoardDrag<Item, Status>({
		canWrite: () => canWrite,
		columns: () => columns,
		reorder: () => reorder,
		move: (row, target) => {
			const message = model.move(row, target);
			if (!message) return false;
			// Clear first so repeated moves are announced, coalescing rapid key presses.
			announcement = '';
			clearTimeout(announceTimer);
			announceTimer = setTimeout(() => (announcement = message), 500);
			return true;
		},
	});

	export function reveal(cardId: string) {
		return focusCard(board, cardId, true);
	}

	/** On a phone, the column chips and tab stops follow the swipe. Measure real spacing at any font scale. */
	function offsets() {
		const nodes = [...board.querySelectorAll<HTMLElement>('[data-column]')];
		return nodes.map((node) => node.offsetLeft - nodes[0].offsetLeft);
	}

	function followScroll() {
		const positions = offsets();
		const distance = (index: number) => Math.abs(positions[index] - board.scrollLeft);
		const next = positions.reduce((closest, _, index) => (distance(index) < distance(closest) ? index : closest), 0);
		if (next === current) return;
		current = next;
		chips?.children[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}
</script>

<div class="mb-2 md:hidden">
	<ChipChoice
		bind:ref={chips}
		group={{ items: columns, label }}
		selection={{
			selected: columns[current]?.key ?? null,
			onselect: (_column, index) => board.scrollTo({ left: offsets()[index] }),
		}}
	>
		{#snippet chip(column)}
			{column.label}
			<span class="tabular-nums">{column.rows.length}</span>
		{/snippet}
	</ChipChoice>
</div>
<div
	bind:this={board}
	data-board
	onscroll={followScroll}
	class="-mx-1 flex snap-x snap-mandatory scroll-px-1 motion-safe:scroll-smooth items-start gap-3 overflow-x-auto px-1 pt-1 pb-4 md:snap-none"
	{@attach (node) => drag.attach(node)}
>
	{#each columns as column, index (column.key)}
		{@const tabIndex = wide.current || index === current ? 0 : -1}
		<section
			data-column={column.key}
			aria-labelledby="{id}-{column.key}"
			class="group/column flex w-full shrink-0 snap-start flex-col gap-2 rounded-xl p-2 md:w-[272px] transition-colors duration-200 {drag
				.target?.status === column.key && drag.liftedId
				? 'bg-muted ring-border ring-1 ring-inset'
				: 'bg-muted/40'}"
		>
			<header class="flex h-8 items-center gap-2 ps-2 pe-1 {action ? 'max-md:h-11' : ''}">
				<h2 id="{id}-{column.key}" class="text-[13px] leading-[18px] font-medium">{column.label}</h2>
				<span
					class="board-count text-muted-foreground text-xs tabular-nums"
					class:board-bump={drag.bumped === column.key}
				>
					{column.rows.length}
				</span>
				{#if canWrite}{@render action?.(column.key, tabIndex)}{/if}
			</header>
			<ol data-list class="relative flex min-h-16 flex-col gap-2" aria-label={column.label}>
				{#each boardRows(column, drag.liftedId, drag.target) as item (item.key)}
					{#if item.kind === 'slot'}
						<li
							aria-hidden="true"
							class="bg-background/60 border-foreground/20 rounded-lg border border-dashed"
							style:height="{item.height}px"
						></li>
					{:else}
						<li data-card={item.row.id} class="board-item">
							<button
								tabindex={tabIndex}
								type="button"
								class="board-card bg-card hover:border-input focus-visible:outline-ring w-full rounded-lg border p-3 text-start shadow-xs hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 {cardLayout}"
								onclick={() => model.open(item.row)}
								onkeydown={(event) => drag.key(board, event, column, item.row)}
								aria-keyshortcuts={canWrite
									? reorder
										? 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown'
										: 'Alt+ArrowLeft Alt+ArrowRight'
									: undefined}
								aria-describedby={canWrite ? id + '-hint' : undefined}
							>
								{@render children(item.row)}
							</button>
						</li>
					{/if}
				{/each}
				{#if canWrite}{@render footer?.(column.key, tabIndex)}{/if}
			</ol>
		</section>
	{/each}
</div>
{#if canWrite}<p id="{id}-hint" class="sr-only">{hint}</p>{/if}
<p role="status" class="sr-only">{announcement}</p>
