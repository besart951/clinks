<!-- Who the tour plan shows as rows: everyone by default, with each person's planned hours on the day. -->
<script lang="ts">
	import Users from '@lucide/svelte/icons/users';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import type { Person } from '#lib/features/collaboration/people.svelte';
	import { workHours } from '#lib/features/spitex/load';
	import type { PlanningModel } from '#lib/features/spitex/planning.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { model, staff, shown }: { model: PlanningModel; staff: Person[]; shown: Person[] } = $props();
	const workspace = useWorkspace();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}<Button {...props} variant="outline" size="sm" class="max-md:h-11">
				<Users class="size-4" /><span class="max-2xl:sr-only">{workspace.t('ui.ws.spitex.staff')}</span>
				<span class="text-muted-foreground tabular-nums">
					{workspace.t('ui.ws.spitex.staff_shown', { shown: shown.length, total: staff.length })}
				</span>
			</Button>{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-72">
		<DropdownMenu.Label>{workspace.t('ui.ws.spitex.staff')}</DropdownMenu.Label>
		{#each staff as person (person.id)}
			<DropdownMenu.CheckboxItem
				checked={!model.hiddenPeople.includes(person.id)}
				onCheckedChange={() => model.togglePerson(person.id)}
				closeOnSelect={false}
			>
				<span class="size-2.5 shrink-0 rounded-full" style:background-color={person.avatarColor}></span>
				<span class="truncate">{person.name}</span>
				<span class="text-muted-foreground ms-auto text-xs tabular-nums">
					{workHours(model.minutesFor(person.id, model.date))} h
				</span>
			</DropdownMenu.CheckboxItem>
		{/each}
		{#if model.hiddenPeople.length > 0}
			<DropdownMenu.Separator />
			<DropdownMenu.Item onclick={() => (model.hiddenPeople = [])}>
				{workspace.t('ui.ws.spitex.show_all')}
			</DropdownMenu.Item>
		{/if}
	</DropdownMenu.Content>
</DropdownMenu.Root>
