<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { focusOnMount } from '#lib/components/common/focus-on-mount';
	import Plus from '@lucide/svelte/icons/plus';
	import { Input } from '@clinks/ui/components/ui/input';
	import TaskCard from './TaskCard.svelte';
	import ChipChoice from '#lib/components/common/ChipChoice.svelte';
	import { BoardDrag, flip, land, type DropTarget as Target } from './board-drag.svelte';
	import './board.css';
	import type { PlannerModel } from '#lib/features/planner/planner.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { taskStatuses, type Task, type TaskStatus } from '@clinks/domain/tasks';
	import { MediaQuery } from 'svelte/reactivity';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model, people, onOpen }: { model: PlannerModel; people: PeopleDirectory; onOpen: (task: Task) => void } =
		$props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('planner.write'));
	const drag = new BoardDrag<Task, TaskStatus>({
		canWrite: () => canWrite,
		find: (id) => model.find(id),
		move,
	});
	let board: HTMLElement;
	let adding = $state<TaskStatus | null>(null);
	let newTitle = $state('');
	let announcement = $state('');
	let announceTimer: ReturnType<typeof setTimeout>;
	onDestroy(() => clearTimeout(announceTimer));

	type DropTarget = Target<TaskStatus>;
	type BoardItem = { kind: 'card'; key: string; task: Task } | { kind: 'slot'; key: string; height: number };

	/** The column's cards, with the drop slot where the lifted card would land. */
	function items(status: TaskStatus, tasks: Task[]): BoardItem[] {
		const list: BoardItem[] = tasks.map((task) => ({ kind: 'card', key: task.id, task }));
		const target = drag.target;
		if (target?.status !== status) return list;
		let seen = 0;
		let at = list.length;
		for (const [position, item] of list.entries()) {
			if (item.kind === 'card' && item.task.id === drag.liftedId) continue;
			if (seen === target.index) {
				at = position;
				break;
			}
			seen += 1;
		}
		list.splice(at, 0, { kind: 'slot', key: 'drop-slot', height: target.height });
		return list;
	}

	/** Moves the task (optimistically, so the board updates at once) and tells screen readers where it went. */
	function move(task: Task, target: DropTarget) {
		const saving = model.moveTo(task, target.status, target.index);
		const column = model.column(target.status);
		const position = column.findIndex((row) => row.id === task.id) + 1;
		// Clear first so the same text twice in a row is still announced.
		announcement = '';
		clearTimeout(announceTimer);
		announceTimer = setTimeout(() => {
			announcement = workspace.t('ui.ws.planner.moved_announce', {
				title: task.title,
				column: workspace.t(`ui.ws.task.status.${target.status}`),
				position: String(position),
				count: String(column.length),
			});
		}, 500);
		return saving;
	}

	/** Keyboard alternative to dragging: Alt + arrow keys move the focused card, which keeps its focus. */
	async function onCardKey(event: KeyboardEvent, task: Task) {
		if (!event.altKey || !canWrite) return;
		const columnIndex = taskStatuses.indexOf(task.status);
		const index = model.column(task.status).findIndex((row) => row.id === task.id);
		const across = (status: TaskStatus) => ({ status, index: Math.min(index, model.column(status).length) });
		const target: DropTarget | null =
			event.key === 'ArrowLeft' && columnIndex > 0
				? across(taskStatuses[columnIndex - 1])
				: event.key === 'ArrowRight' && columnIndex < taskStatuses.length - 1
					? across(taskStatuses[columnIndex + 1])
					: event.key === 'ArrowUp' && index > 0
						? { status: task.status, index: index - 1 }
						: event.key === 'ArrowDown' && index < model.column(task.status).length - 1
							? { status: task.status, index: index + 1 }
							: null;
		if (!target) return;
		event.preventDefault();
		// Scroll to the new position while neighbouring cards animate into place.
		await flip(board, () => void move(task, target), task.id);
		if (target.status !== task.status) drag.bump(target.status);
		const card = board.querySelector<HTMLElement>(`[data-card="${task.id}"]`);
		card?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
		card?.querySelector('button')?.focus({ preventScroll: true });
		land(card);
	}

	/** Phones show one column at a time; the chips above jump between them and follow the swipe. */
	const wide = new MediaQuery('min-width: 48rem');
	let current = $state(0);
	function columnWidth() {
		return board.querySelector<HTMLElement>('[data-column]')?.offsetWidth ?? board.clientWidth;
	}
	function showColumn(index: number) {
		board.scrollTo({ left: index * (columnWidth() + 12) });
	}
	let chips = $state<HTMLElement>();
	function followScroll() {
		const next = Math.round(board.scrollLeft / (columnWidth() + 12));
		if (next === current) return;
		current = next;
		chips?.children[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	}

	// Only follow a task created here. Background sync must never move a user's board.
	onMount(() => {
		model.onCreated = async (task) => {
			await tick();
			if (!board?.isConnected || task.tenantId !== workspace.session.tenantId) return;
			const card = board.querySelector<HTMLElement>(`[data-card="${task.id}"]`);
			if (card) {
				card.scrollIntoView({ block: 'nearest', inline: 'center' });
				card.querySelector('button')?.focus({ preventScroll: true });
			} else {
				toast.info(workspace.t('ui.ws.planner.filtered_out'), {
					action: {
						label: workspace.t('ui.ws.keys.open'),
						onClick: () => board?.isConnected && task.tenantId === workspace.session.tenantId && onOpen(task),
					},
				});
			}
		};
		return () => {
			model.onCreated = undefined;
		};
	});

	async function add(status: TaskStatus) {
		const title = newTitle;
		newTitle = '';
		await model.quickAdd(title, status);
	}
</script>

<div class="mb-2 md:hidden">
	<ChipChoice
		bind:ref={chips}
		items={model.columns.map((column) => ({ ...column, key: column.status }))}
		selected={model.columns[current]?.status ?? null}
		label={workspace.t('ui.ws.planner.columns')}
		onselect={(_column, index) => showColumn(index)}
	>
		{#snippet chip(column)}
			{workspace.t(`ui.ws.task.status.${column.status}`)}
			<span class="tabular-nums">{column.tasks.length}</span>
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
	{#each model.columns as column, index (column.status)}
		{@const tabIndex = wide.current || index === current ? 0 : -1}
		{@const label = workspace.t(`ui.ws.task.status.${column.status}`)}
		<section
			data-column={column.status}
			aria-labelledby="column-{column.status}"
			class="group/column flex w-full shrink-0 snap-start flex-col gap-2 rounded-xl p-2 md:w-[272px] transition-colors duration-200 {drag
				.target?.status === column.status && drag.liftedId
				? 'bg-muted ring-border ring-1 ring-inset'
				: 'bg-muted/40'}"
		>
			<header class="flex h-8 max-md:h-11 items-center gap-2 ps-2 pe-1">
				<h2 id="column-{column.status}" class="text-[13px] leading-[18px] font-medium">{label}</h2>
				<span
					class="board-count text-muted-foreground text-xs tabular-nums"
					class:board-bump={drag.bumped === column.status}
				>
					{column.tasks.length}
				</span>
				{#if canWrite}
					<button
						tabindex={tabIndex}
						type="button"
						data-no-drag
						class="touch-target grid place-items-center text-muted-foreground hover:text-foreground hover:bg-background ms-auto rounded-md p-1 max-md:opacity-100 opacity-0 transition-opacity group-focus-within/column:opacity-100 group-hover/column:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
						onclick={() => (adding = column.status)}
						aria-label={workspace.t('ui.ws.planner.add_in', { column: label })}
					>
						<Plus class="size-4" />
					</button>
				{/if}
			</header>
			<ol data-list class="relative flex min-h-16 flex-col gap-2" aria-label={label}>
				{#each items(column.status, column.tasks) as item (item.key)}
					{#if item.kind === 'slot'}
						<li
							aria-hidden="true"
							class="bg-background/60 border-foreground/20 rounded-lg border border-dashed"
							style:height="{item.height}px"
						></li>
					{:else}
						<li data-card={item.task.id} class="board-item">
							<button
								tabindex={tabIndex}
								type="button"
								class="board-card bg-card hover:border-input focus-visible:outline-ring block w-full rounded-lg border p-3 text-left shadow-xs hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2"
								onclick={() => onOpen(item.task)}
								onkeydown={(event) => onCardKey(event, item.task)}
								aria-keyshortcuts={canWrite ? 'Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown' : undefined}
								aria-describedby={canWrite ? 'board-hint' : undefined}
							>
								<TaskCard task={item.task} {people} />
							</button>
						</li>
					{/if}
				{/each}
				{#if adding === column.status}
					<li>
						<Input
							tabindex={tabIndex}
							{@attach focusOnMount}
							bind:value={newTitle}
							placeholder={workspace.t('ui.ws.planner.quick_add')}
							aria-label={workspace.t('ui.ws.planner.quick_add')}
							onkeydown={(event) => {
								if (event.key === 'Enter') void add(column.status);
								if (event.key === 'Escape') adding = null;
							}}
							onblur={() => {
								if (newTitle.trim()) void add(column.status);
								adding = null;
							}}
						/>
					</li>
				{/if}
			</ol>
		</section>
	{/each}
</div>
<!-- Read with each card; sighted users find the same help behind the «i» next to the page title. -->
{#if canWrite}<p id="board-hint" class="sr-only">{workspace.t('ui.ws.planner.keyboard_hint')}</p>{/if}
<p role="status" class="sr-only">{announcement}</p>
