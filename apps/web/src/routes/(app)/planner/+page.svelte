<script lang="ts">
	import { innerWidth } from 'svelte/reactivity/window';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import Plus from '@lucide/svelte/icons/plus';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import * as Table from '@clinks/ui/components/ui/table';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Label } from '@clinks/ui/components/ui/label';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import SearchInput from '#lib/components/common/SearchInput.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import StatusBadge from '#lib/components/common/StatusBadge.svelte';
	import PersonAvatar from '#lib/components/common/PersonAvatar.svelte';
	import { priorityTone } from '#lib/components/common/tones';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import SharedBoard from '#lib/components/planner/SharedBoard.svelte';
	import KanbanBoard from '#lib/components/planner/KanbanBoard.svelte';
	import TaskMonth from '#lib/components/planner/TaskMonth.svelte';
	import TaskWindow from '#lib/components/planner/TaskWindow.svelte';
	import TaskSheet from '#lib/components/planner/TaskSheet.svelte';
	import { PlannerModel, type PlannerView } from '#lib/features/planner/planner.svelte';
	import { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { today } from '@clinks/domain/dates';
	import type { Task } from '@clinks/domain/types';
	import { navigate, routeQuery, setQuery } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const collabUrl = import.meta.env.VITE_COLLAB_URL as string | undefined;
	const model = new PlannerModel(workspace);
	const people = new PeopleDirectory(workspace);
	const canWrite = $derived(workspace.session.can('planner.write'));
	let sheet: TaskSheet;
	let selected = $state<Task['id'] | null>(null);
	let taskWindow = $state<TaskWindow | null>(null);
	/** Room a docked task window takes on the right, so the board is not under it. */
	let reserved = $state(0);
	let board = $state<HTMLElement | null>(null);
	/** Only what the window really covers: the page may already end left of it. */
	const aside = $derived(
		reserved && board && innerWidth.current
			? Math.max(0, board.getBoundingClientRect().right - (innerWidth.current - reserved) + 16)
			: 0,
	);
	const query = routeQuery(page.url);
	if (query.get('view')) model.view = query.get('view') as PlannerView;

	onMount(() => {
		const stop = model.resource.connect();
		const stopShortcut = workspace.registerNewAction(() => canWrite && sheet.show());
		void openFromQuery();
		return () => {
			stop();
			stopShortcut();
		};
	});

	async function openFromQuery() {
		const taskId = query.get('task');
		if (query.get('new') === '1' && canWrite) sheet.show();
		// Older links (`/planner?task=…`) lead to the task's own page.
		else if (taskId) await navigate(`/planner/${taskId}`, { replace: true });
	}

	function open(task: Task) {
		if (task.id === selected) return;
		// An open window shows the next task; it asks first when changes would be lost.
		if (selected && taskWindow) taskWindow.leave(() => (selected = task.id));
		else selected = task.id;
	}
</script>

<svelte:head><title>{workspace.t('ui.ws.module.planner')} · CLinks</title></svelte:head>

<!-- A docked task window takes the right edge; the board moves aside instead of lying under it. -->
<div bind:this={board} style:padding-inline-end="{aside}px">
	<ModuleGate module="planner" permission="planner.read">
		<PageHeader
			title={workspace.t('ui.ws.module.planner')}
			description={workspace.t('ui.ws.planner.page_text')}
			help={canWrite ? workspace.t('ui.ws.planner.keyboard_hint') : undefined}
		>
			{#snippet actions()}
				{#if canWrite}<Button onclick={() => sheet.show()} aria-keyshortcuts="N">
						<Plus class="size-4" />{workspace.t('ui.ws.command.new_task')}
					</Button>{/if}
			{/snippet}
		</PageHeader>

		{#if collabUrl && workspace.remote && workspace.session.tenantId}{#key workspace.session.tenantId}<SharedBoard
					endpoint={collabUrl}
					tenantId={workspace.session.tenantId}
					writable={canWrite}
				/>{/key}{/if}
		<div class="mb-4 flex flex-wrap items-center gap-2">
			<SearchInput bind:value={model.search} label={workspace.t('ui.ws.planner.search')} class="w-full sm:w-64" />
			<Choice
				bind:value={model.priority}
				class="w-40"
				label={workspace.t('ui.ws.planner.priority')}
				options={[
					{ value: '', label: workspace.t('ui.ws.planner.all_priorities') },
					...(['urgent', 'high', 'medium', 'low'] as const).map((priority) => ({
						value: priority,
						label: workspace.t(`ui.ws.task.priority.${priority}`),
					})),
				]}
			/>
			<Choice
				bind:value={model.label}
				class="w-40"
				label={workspace.t('ui.ws.planner.labels')}
				options={[
					{ value: '', label: workspace.t('ui.ws.planner.all_labels') },
					...model.labels.map((label) => ({ value: label, label })),
				]}
			/>
			<div class="flex items-center gap-2">
				<Switch id="only-mine" bind:checked={model.onlyMine} /><Label for="only-mine">
					{workspace.t('ui.ws.planner.only_mine')}
				</Label>
			</div>
			<div class="flex-1"></div>
			<Tabs.Root
				value={model.view}
				onValueChange={(view) => {
					model.view = view as PlannerView;
					void setQuery(page.url, { view });
				}}
			>
				<Tabs.List>
					<Tabs.Trigger value="board">{workspace.t('ui.ws.planner.view_board')}</Tabs.Trigger>
					<Tabs.Trigger value="list">{workspace.t('ui.ws.planner.view_list')}</Tabs.Trigger>
					<Tabs.Trigger value="calendar">{workspace.t('ui.ws.planner.view_calendar')}</Tabs.Trigger>
				</Tabs.List>
			</Tabs.Root>
		</div>

		<AsyncView resource={model.resource} skeleton="cards">
			{#if model.view === 'board'}
				<KanbanBoard {model} {people} onOpen={open} />
			{:else if model.view === 'list'}
				<div class="rounded-xl border">
					<Table.Root>
						<Table.Header>
							<Table.Row>
								<Table.Head class="w-10">
									<span class="sr-only">{workspace.t('ui.ws.task.status.done')}</span>
								</Table.Head>
								<Table.Head>{workspace.t('ui.ws.calendar.title')}</Table.Head>
								<Table.Head class="hidden md:table-cell">{workspace.t('ui.ws.status')}</Table.Head>
								<Table.Head>{workspace.t('ui.ws.planner.priority')}</Table.Head>
								<Table.Head class="hidden sm:table-cell">{workspace.t('ui.ws.planner.due')}</Table.Head>
								<Table.Head class="hidden lg:table-cell">{workspace.t('ui.ws.planner.assignees')}</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each [...model.filtered].sort( (left, right) => (left.dueDate ?? '9999').localeCompare(right.dueDate ?? '9999') ) as task (task.id)}
								<Table.Row>
									<Table.Cell>
										<Checkbox
											checked={task.status === 'done'}
											disabled={!canWrite}
											onCheckedChange={() => model.toggleDone(task)}
											aria-label={workspace.t('ui.ws.planner.mark_done', { title: task.title })}
										/>
									</Table.Cell>
									<Table.Cell>
										<button
											class="text-left font-medium hover:underline {task.status === 'done'
												? 'text-muted-foreground line-through'
												: ''}"
											onclick={() => open(task)}
										>
											{task.title}
										</button>
									</Table.Cell>
									<Table.Cell class="hidden md:table-cell">
										{workspace.t(`ui.ws.task.status.${task.status}`)}
									</Table.Cell>
									<Table.Cell>
										<StatusBadge
											tone={priorityTone[task.priority]}
											label={workspace.t(`ui.ws.task.priority.${task.priority}`)}
										/>
									</Table.Cell>
									<Table.Cell
										class="hidden sm:table-cell {task.dueDate && task.dueDate < today() && task.status !== 'done'
											? 'text-destructive'
											: ''}"
									>
										{task.dueDate ? workspace.i18n.date(task.dueDate) : '—'}
									</Table.Cell>
									<Table.Cell class="hidden lg:table-cell">
										<div class="flex -space-x-1.5">
											{#each task.assigneeIds as id (id)}{@const person = people.get(id)}{#if person}<span
														class="ring-background rounded-full ring-2"
													>
														<PersonAvatar {person} size="xs" />
													</span>{/if}{/each}
										</div>
									</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>
			{:else}
				<TaskMonth tasks={model.filtered} onOpen={open} />
			{/if}
		</AsyncView>
	</ModuleGate>
</div>

<TaskSheet
	bind:this={sheet}
	contacts={model.resource.data?.contacts ?? []}
	{people}
	onClose={() => setQuery(page.url, { new: null })}
/>

{#if selected}
	<TaskWindow
		bind:this={taskWindow}
		id={selected}
		onClose={() => (selected = null)}
		onreserve={(width) => (reserved = width)}
	/>
{/if}
