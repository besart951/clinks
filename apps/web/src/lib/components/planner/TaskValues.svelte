<!--
	A task for someone who may only read it: what it is (`main`: description and checklist) or how it is handled
	(`meta`: status, priority, due date, people, contact, labels), as text instead of a locked form.
-->
<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Circle from '@lucide/svelte/icons/circle';
	import ValueList from '#lib/components/common/ValueList.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import type { Task } from '@clinks/domain/tasks';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		task,
		part,
		people,
		contacts = [],
	}: { task: Task; part: 'main' | 'meta'; people?: PeopleDirectory; contacts?: PartyView[] } = $props();
	const workspace = useWorkspace();
	const doneItems = $derived(task.checklist.filter((item) => item.done).length);
	const assignees = $derived(
		task.assigneeIds
			.map((id) => people?.get(id)?.name)
			.filter(Boolean)
			.join(', '),
	);
</script>

{#snippet checklist()}
	<ul class="grid gap-1">
		{#each task.checklist as item, index (index)}
			<li class="flex items-start gap-2">
				{#if item.done}<Check class="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />{:else}<Circle
						class="text-muted-foreground mt-0.5 size-4 shrink-0"
						aria-hidden="true"
					/>{/if}
				<span class={item.done ? 'text-muted-foreground line-through' : ''}>{item.text}</span>
				<span class="sr-only">
					{workspace.t(item.done ? 'ui.ws.planner.item_done' : 'ui.ws.planner.item_open')}
				</span>
			</li>
		{/each}
	</ul>
{/snippet}

{#if part === 'main'}
	<ValueList
		items={[
			{ label: workspace.t('ui.ws.planner.description'), value: task.description, long: true },
			{
				label: `${workspace.t('ui.ws.planner.checklist')} (${doneItems}/${task.checklist.length})`,
				content: task.checklist.length > 0 ? checklist : undefined,
				long: true,
			},
		]}
	/>
	{#if !task.description && task.checklist.length === 0}
		<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.planner.no_description')}</p>
	{/if}
{:else}
	<ValueList
		columns={2}
		items={[
			{ label: workspace.t('ui.ws.status'), value: workspace.t(`ui.ws.task.status.${task.status}`) },
			{ label: workspace.t('ui.ws.planner.priority'), value: workspace.t(`ui.ws.task.priority.${task.priority}`) },
			{ label: workspace.t('ui.ws.planner.due'), value: task.dueDate && workspace.i18n.date(task.dueDate), long: true },
			{ label: workspace.t('ui.ws.planner.assignees'), value: assignees, long: true },
			{
				label: workspace.t('ui.ws.calendar.contact'),
				value: contacts.find((contact) => contact.id === task.partyId)?.name,
				long: true,
			},
			{ label: workspace.t('ui.ws.planner.labels'), value: task.labels.join(', '), long: true },
		]}
	/>
{/if}
