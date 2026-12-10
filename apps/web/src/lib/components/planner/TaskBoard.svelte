<!--
	The calendar's board for tasks: the planner's columns by status with drag & drop, its own search and filters
	(priority, label) and, with the API, the shared board notes. «Nur meine» is the calendar's chip.
-->
<script lang="ts">
	import SearchInput from '#lib/components/common/SearchInput.svelte';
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

{#if collabUrl && workspace.remote && tenantId}{#key tenantId}<SharedBoard
			endpoint={collabUrl}
			{tenantId}
			writable={workspace.session.can('planner.write')}
		/>{/key}{/if}
<div class="mb-4 flex flex-wrap items-center gap-2">
	<SearchInput bind:value={model.search} label={workspace.t('ui.ws.planner.search')} class="w-full sm:w-64" />
	<Choice
		bind:value={model.priority}
		class="w-40"
		label={workspace.t('ui.ws.planner.priority')}
		options={[
			{ value: '', label: workspace.t('ui.ws.planner.all_priorities') },
			...priorities.map((priority) => ({ value: priority, label: workspace.t(`ui.ws.task.priority.${priority}`) })),
		]}
	/>
	{#if model.labels.length > 0}
		<Choice
			bind:value={model.label}
			class="w-40"
			label={workspace.t('ui.ws.planner.labels')}
			options={[
				{ value: '', label: workspace.t('ui.ws.planner.all_labels') },
				...model.labels.map((label) => ({ value: label, label })),
			]}
		/>
	{/if}
</div>
<AsyncView resource={model.resource} skeleton="cards">
	<KanbanBoard {model} {people} onOpen={onopen} />
</AsyncView>
