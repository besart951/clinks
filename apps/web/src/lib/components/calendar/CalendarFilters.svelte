<!--
	What the calendar shows, as visible chips rather than a menu: only one's own appointments, the kinds of the
	workspace's modules, and who else (a menu, as the team can be long). A pressed chip carries a tick, so its state
	does not rest on colour. The row scrolls sideways on a phone; `lead` comes first (the period on a phone).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import type { AppointmentKind } from '@clinks/domain/types';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		model,
		people,
		kinds,
		lead,
	}: { model: CalendarModel; people: PeopleDirectory; kinds: readonly AppointmentKind[]; lead?: Snippet } = $props();
	const workspace = useWorkspace();
	const hiddenCount = $derived(model.hiddenPeople.length + (model.showOpen ? 0 : 1));
	const chip =
		'flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background text-muted-foreground hover:text-foreground aria-pressed:hover:text-background';
</script>

<div
	class="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] print:hidden"
	role="group"
	aria-label={workspace.t('ui.ws.filter.title')}
>
	{@render lead?.()}
	<button type="button" class={chip} aria-pressed={model.onlyMine} onclick={() => model.toggleMine()}>
		{#if model.onlyMine}<Check class="size-3.5" />{/if}{workspace.t('ui.ws.calendar.only_mine')}
	</button>
	{#if kinds.length > 1}
		{#each kinds as kind (kind)}
			{@const shown = !model.hiddenKinds.includes(kind)}
			<button type="button" class={chip} aria-pressed={shown} onclick={() => model.toggleKind(kind)}>
				{#if shown}<Check class="size-3.5" />{/if}{workspace.t(`ui.ws.calendar.kind_${kind}`)}
			</button>
		{/each}
	{/if}
	{#if !model.onlyMine && people.people.length > 0}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger class="{chip} {hiddenCount > 0 ? 'border-foreground text-foreground' : ''}">
				{workspace.t('ui.ws.calendar.people')}{#if hiddenCount > 0}<span
						class="bg-primary text-primary-foreground grid min-w-5 place-items-center rounded-full px-1 text-[11px] tabular-nums"
					>
						{hiddenCount}<span class="sr-only">{workspace.t('ui.ws.calendar.people_hidden')}</span>
					</span>{/if}<ChevronDown class="size-3.5" />
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start" class="w-60">
				{#each people.people as person (person.id)}
					<DropdownMenu.CheckboxItem
						checked={!model.hiddenPeople.includes(person.id)}
						onCheckedChange={() => model.togglePerson(person.id)}
						closeOnSelect={false}
					>
						<span class="size-2.5 rounded-full" style:background-color={person.avatarColor}></span>{person.name}
					</DropdownMenu.CheckboxItem>
				{/each}
				<DropdownMenu.CheckboxItem bind:checked={model.showOpen} closeOnSelect={false}>
					{workspace.t('ui.ws.calendar.open')}
				</DropdownMenu.CheckboxItem>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	{/if}
</div>
