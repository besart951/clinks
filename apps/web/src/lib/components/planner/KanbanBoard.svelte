<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { focusOnMount } from '#lib/components/common/focus-on-mount';
	import Plus from '@lucide/svelte/icons/plus';
	import { Input } from '@clinks/ui/components/ui/input';
	import TaskCard from './TaskCard.svelte';
	import StatusBoard from '#lib/components/common/board/StatusBoard.svelte';
	import type { DropTarget } from '#lib/components/common/board/board-layout';
	import type { PlannerModel } from '#lib/features/planner/planner.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { Task, TaskStatus } from '@clinks/domain/tasks';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model, people, onOpen }: { model: PlannerModel; people: PeopleDirectory; onOpen: (task: Task) => void } =
		$props();
	const workspace = useWorkspace();
	const canWrite = $derived(workspace.session.can('planner.write'));
	let board: { reveal(id: string): boolean } | undefined;
	let adding = $state<TaskStatus | null>(null);
	let newTitle = $state('');
	function label(status: TaskStatus) {
		return workspace.t(`ui.ws.task.status.${status}`);
	}

	function move(task: Task, target: DropTarget<TaskStatus>) {
		void model.moveTo(task, target.status, target.index);
		const column = model.column(target.status);
		const position = column.findIndex((row) => row.id === task.id) + 1;
		if (!position) return null;
		return workspace.t('ui.ws.planner.moved_announce', {
			title: task.title,
			column: label(target.status),
			position: String(position),
			count: String(column.length),
		});
	}

	// Only follow a task created here. Background sync must never move a user's board.
	onMount(() => {
		model.onCreated = async (task) => {
			await tick();
			if (!board || task.tenantId !== workspace.session.tenantId) return;
			if (!board.reveal(task.id)) {
				toast.info(workspace.t('ui.ws.planner.filtered_out'), {
					action: {
						label: workspace.t('ui.ws.keys.open'),
						onClick: () => board && task.tenantId === workspace.session.tenantId && onOpen(task),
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

<StatusBoard
	bind:this={board}
	model={{
		columns: model.columns.map(({ status, tasks }) => ({ key: status, label: label(status), rows: tasks })),
		canWrite,
		reorder: true,
		open: onOpen,
		move,
	}}
	presentation={{ label: workspace.t('ui.ws.planner.columns'), hint: workspace.t('ui.ws.planner.keyboard_hint') }}
>
	{#snippet children(task)}
		<TaskCard {task} {people} />
	{/snippet}
	{#snippet action(status, tabIndex)}
		<button
			tabindex={tabIndex}
			type="button"
			data-no-drag
			class="touch-target grid place-items-center text-muted-foreground hover:text-foreground hover:bg-background ms-auto rounded-md p-1 max-md:opacity-100 opacity-0 transition-opacity group-focus-within/column:opacity-100 group-hover/column:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
			onclick={() => (adding = status)}
			aria-label={workspace.t('ui.ws.planner.add_in', { column: label(status) })}
		>
			<Plus class="size-4" />
		</button>
	{/snippet}
	{#snippet footer(status, tabIndex)}
		{#if adding === status}
			<li>
				<Input
					tabindex={tabIndex}
					{@attach focusOnMount}
					bind:value={newTitle}
					placeholder={workspace.t('ui.ws.planner.quick_add')}
					aria-label={workspace.t('ui.ws.planner.quick_add')}
					onkeydown={(event) => {
						if (event.key === 'Enter') void add(status);
						if (event.key === 'Escape') adding = null;
					}}
					onblur={() => {
						if (newTitle.trim()) void add(status);
						adding = null;
					}}
				/>
			</li>
		{/if}
	{/snippet}
</StatusBoard>
