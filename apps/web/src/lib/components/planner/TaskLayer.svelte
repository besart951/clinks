<!--
	Where the calendar's tasks open: a new one in the sheet, an existing one in the movable window (docked on the right,
	the page then reserves its width through `onreserve`). An open window shows the next task picked; it asks first
	when changes would be lost.
-->
<script lang="ts">
	import TaskSheet from './TaskSheet.svelte';
	import TaskWindow from './TaskWindow.svelte';
	import type { PlannerModel } from '#lib/features/planner/planner.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { Task } from '@clinks/domain/tasks';
	import type { Draft } from '@clinks/contracts/repository';

	let {
		model,
		people,
		onreserve,
		onclose,
	}: {
		model: PlannerModel;
		people: PeopleDirectory;
		onreserve: (width: number) => void;
		/** The new-task sheet closed. */
		onclose?: () => void;
	} = $props();
	let sheet = $state<TaskSheet>();
	let taskWindow = $state<TaskWindow | null>(null);
	let selected = $state<Task['id'] | null>(null);

	export function open(task: Task) {
		if (task.id === selected) return;
		if (selected && taskWindow) taskWindow.leave(() => (selected = task.id));
		else selected = task.id;
	}

	/** A new task, due on the day the calendar shows when it is not today. */
	export function create(preset: Partial<Draft<Task>> = {}) {
		sheet?.show(preset);
	}
</script>

<TaskSheet
	bind:this={sheet}
	contacts={model.resource.data?.contacts ?? []}
	{people}
	onClose={onclose}
	onSaved={(task) => model.created(task)}
/>

{#if selected}
	<TaskWindow bind:this={taskWindow} id={selected} onClose={() => (selected = null)} {onreserve} />
{/if}
