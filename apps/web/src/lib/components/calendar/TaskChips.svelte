<!--
	Tasks due on a day as small chips above the appointments: they have no time, so they never take room in the time
	grid. A chip opens the task; a done task is struck through. Past `limit`, the rest is counted.
-->
<script lang="ts">
	import Circle from '@lucide/svelte/icons/circle';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import { today } from '@clinks/domain/dates';
	import type { Task } from '@clinks/domain/tasks';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { tasks, onopen, limit = 3 }: { tasks: readonly Task[]; onopen: (task: Task) => void; limit?: number } = $props();
	const workspace = useWorkspace();
</script>

{#if tasks.length > 0}
	<ul class="grid gap-0.5 text-start text-xs font-normal">
		{#each tasks.slice(0, limit) as task (task.id)}
			{@const done = task.status === 'done'}
			{@const late = !done && task.dueDate !== null && task.dueDate < today()}
			<li class="min-w-0">
				<button
					type="button"
					class="bg-muted/60 hover:bg-accent focus-visible:ring-ring/50 flex min-h-6 max-md:min-h-11 w-full min-w-0 items-center gap-1 rounded-md border border-dashed px-1.5 outline-none focus-visible:ring-[3px] {late
						? 'border-destructive/60'
						: ''}"
					onclick={() => onopen(task)}
				>
					{#if done}<CircleCheck class="text-muted-foreground size-3 shrink-0" aria-hidden="true" />{:else}<Circle
							class="size-3 shrink-0 {late ? 'text-destructive' : 'text-muted-foreground'}"
							aria-hidden="true"
						/>{/if}
					<span class="sr-only">{workspace.t('ui.ws.calendar.task')}:</span>
					<span class="truncate {done ? 'text-muted-foreground line-through' : ''}">{task.title}</span>
				</button>
			</li>
		{/each}
		{#if tasks.length > limit}
			<li class="text-muted-foreground px-1.5">
				{workspace.t('ui.ws.calendar.tasks_more', { count: tasks.length - limit })}
			</li>
		{/if}
	</ul>
{/if}
