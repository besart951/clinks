<!--
	The calendar's board for tasks: the planner's columns by status with drag & drop, its own search and filters
	(priority, label) and, with the API, the shared board notes. «Nur meine» is the calendar's chip.
-->
<script lang="ts">
	import FilterBar from '#lib/components/common/FilterBar.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import SharedBoard from './SharedBoard.svelte';
	import KanbanBoard from './KanbanBoard.svelte';
	import AsyncView from '#lib/components/common/AsyncView.svelte';
	import type { PlannerModel } from '#lib/features/planner/planner.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { Task, TaskPriority } from '@clinks/domain/tasks';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model, people, onopen }: { model: PlannerModel; people: PeopleDirectory; onopen: (task: Task) => void } =
		$props();
	const workspace = useWorkspace();
	const collabUrl = import.meta.env.VITE_COLLAB_URL as string | undefined;
	const tenantId = $derived(workspace.session.tenantId);
	const priorities = ['urgent', 'high', 'medium', 'low'] as const satisfies readonly TaskPriority[];
</script>

{#if collabUrl && workspace.collaborationToken && tenantId}{#key tenantId}<SharedBoard
			endpoint={collabUrl}
			{tenantId}
			writable={workspace.session.can('planner.write')}
		/>{/key}{/if}
<FilterBar
	bind:search={model.search}
	searchLabel={workspace.t('ui.ws.planner.search')}
	reset={{
		active: Number(!!model.priority) + Number(!!model.label),
		onreset: () => {
			model.priority = '';
			model.label = '';
		},
	}}
>
	{#snippet filters()}
		<Choice
			bind:value={model.priority}
			field={{ class: 'w-full', label: workspace.t('ui.ws.planner.priority') }}
			options={[
				{ value: '', label: workspace.t('ui.ws.planner.all_priorities') },
				...priorities.map((priority) => ({ value: priority, label: workspace.t(`ui.ws.task.priority.${priority}`) })),
			]}
		/>
		{#if model.labels.length > 0}
			<Choice
				bind:value={model.label}
				field={{ class: 'w-full', label: workspace.t('ui.ws.planner.labels') }}
				options={[
					{ value: '', label: workspace.t('ui.ws.planner.all_labels') },
					...model.labels.map((label) => ({ value: label, label })),
				]}
			/>
		{/if}
	{/snippet}
</FilterBar>
<AsyncView resource={model.resource} skeleton="cards">
	<KanbanBoard {model} {people} onOpen={onopen} />
</AsyncView>
