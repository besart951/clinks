<!--
	What the calendar shows, as visible chips rather than a menu: appointments and tasks, only one's own, the kinds of
	the workspace's modules, and who else (a menu, as the team can be long). As in the design, a coloured chip is tinted
	with a filled dot when pressed and plain with a hollow ring when not, so its state does not rest on colour; a
	neutral chip carries a tick. On a phone the period stays beside the filter toggle and applied filters remain visible. The
	board sorts one type by status, so there the type chips pick one; kinds, people and «Abgesagte» only concern
	appointments.
-->
<script lang="ts">
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { Button } from '@clinks/ui/components/ui/button';
	import Count from '@clinks/ui/kit/Count.svelte';
	import type { Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import { boardType, type CalendarAccess, type CalendarType } from '#lib/features/calendar/calendar-views';
	import type { PeopleDirectory } from '#lib/features/collaboration/people.svelte';
	import type { AppointmentKind } from '@clinks/domain/appointments';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		model,
		people,
		access,
		lead,
	}: {
		model: CalendarModel;
		people: PeopleDirectory;
		access: Pick<CalendarAccess, 'kinds' | 'types' | 'boards'>;
		lead?: Snippet;
	} = $props();
	const workspace = useWorkspace();
	const typeLabels = {
		appointments: 'ui.ws.calendar.type_appointments',
		tasks: 'ui.ws.calendar.type_tasks',
	} as const satisfies Record<CalendarType, string>;
	const board = $derived(model.display === 'board');
	/** On the board one type at a time; elsewhere any of them. */
	const types = $derived(board ? access.boards : access.types);
	const boarded = $derived(board ? boardType(model.state, access.boards) : null);
	const shows = (type: CalendarType) => (boarded ? boarded === type : model.shows(type));
	const appointments = $derived(shows('appointments'));
	const hiddenCount = $derived(model.hiddenPeople.length + (model.showOpen ? 0 : 1));
	let expanded = $state(false);
	const filterId = $props.id();
	const summary = $derived.by(() => {
		const items: string[] = [];
		if (model.onlyMine) items.push(workspace.t('ui.ws.calendar.only_mine'));
		if (types.length > 1) {
			for (const type of types)
				if (!shows(type)) items.push(workspace.t('ui.ws.calendar.excluding', { name: workspace.t(typeLabels[type]) }));
		}
		if (appointments) {
			for (const kind of access.kinds) {
				if (model.hiddenKinds.includes(kind))
					items.push(workspace.t('ui.ws.calendar.excluding', { name: workspace.t(`ui.ws.calendar.kind_${kind}`) }));
			}
			if (!model.onlyMine && hiddenCount > 0)
				items.push(workspace.t('ui.ws.calendar.people_hidden', { count: hiddenCount }));
		}
		return items;
	});
	const chip =
		'touch-target bg-card text-muted-foreground hover:text-foreground aria-pressed:text-foreground flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors pointer-coarse:min-h-9';
	/** The colour a chip carries; the same as the kind's dot elsewhere (lists, start page). */
	const typeColors = {
		appointments: 'var(--primary)',
		tasks: 'var(--label-yellow)',
	} as const satisfies Record<CalendarType, string>;
	const kindColors = {
		physio: 'var(--label-blue)',
		spitex: 'var(--label-green)',
		meeting: 'var(--label-purple)',
		other: 'var(--label-gray)',
	} as const satisfies Record<AppointmentKind, string>;
</script>

<!-- A coloured chip: tinted with a filled dot when pressed, plain with a hollow ring when not. -->
{#snippet tinted(label: string, color: string, pressed: boolean, onclick: () => void)}
	<button
		type="button"
		class="{chip} aria-pressed:border-[color-mix(in_oklab,var(--chip)_40%,var(--card))] aria-pressed:tint-[color:var(--chip)]"
		style:--chip={color}
		aria-pressed={pressed}
		{onclick}
	>
		<span
			class="size-2 shrink-0 rounded-full border-[1.5px] border-[var(--chip)] {pressed ? 'bg-[var(--chip)]' : ''}"
			aria-hidden="true"
		></span>{label}
	</button>
{/snippet}

{#if lead && !board}
	<div class="flex flex-wrap items-center justify-between gap-1.5 print:hidden">
		{@render lead()}
		<Button variant="outline" aria-controls={filterId} aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
			<SlidersHorizontal />{workspace.t('ui.ws.filter.title')}
			<ChevronDown class={expanded ? 'rotate-180' : ''} />
		</Button>
	</div>
	{#if !expanded && summary.length}
		<p class="text-primary mt-2 text-xs font-medium">{summary.join(' · ')}</p>
	{/if}
{/if}

<div
	id={filterId}
	class="items-center gap-1.5 print:hidden {lead && !board
		? expanded
			? 'mt-2 flex flex-wrap'
			: 'hidden'
		: 'flex flex-wrap'}"
	role="group"
	aria-label={workspace.t('ui.ws.filter.title')}
>
	{#if board}{@render lead?.()}{/if}
	{#if types.length > 1}
		{#each types as type (type)}
			{@render tinted(workspace.t(typeLabels[type]), typeColors[type], shows(type), () =>
				board ? model.showOnly(type) : model.toggleType(type),
			)}
		{/each}
		<span class="bg-border mx-1 hidden h-5 w-px shrink-0 md:block" aria-hidden="true"></span>
	{/if}
	<button
		type="button"
		class="{chip} aria-pressed:border-foreground/40 aria-pressed:bg-muted"
		aria-pressed={model.onlyMine}
		onclick={() => model.toggleMine()}
	>
		{#if model.onlyMine}<Check class="size-3.5" />{/if}{workspace.t('ui.ws.calendar.only_mine')}
	</button>
	{#if appointments && access.kinds.length > 1}
		{#each access.kinds as kind (kind)}
			{@render tinted(
				workspace.t(`ui.ws.calendar.kind_${kind}`),
				kindColors[kind],
				!model.hiddenKinds.includes(kind),
				() => model.toggleKind(kind),
			)}
		{/each}
	{/if}
	{#if appointments && board}
		<button
			type="button"
			class="{chip} aria-pressed:border-foreground/40 aria-pressed:bg-muted"
			aria-pressed={model.showCancelled}
			onclick={() => (model.showCancelled = !model.showCancelled)}
		>
			{#if model.showCancelled}<Check class="size-3.5" />{/if}{workspace.t('ui.ws.calendar.show_cancelled')}
		</button>
	{/if}
	{#if appointments && !model.onlyMine && people.people.length > 0}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger class="{chip} {hiddenCount > 0 ? 'border-foreground text-foreground' : ''}">
				{workspace.t('ui.ws.calendar.people')}{#if hiddenCount > 0}<Count
						value={hiddenCount}
						label={workspace.t('ui.ws.calendar.people_hidden', { count: hiddenCount })}
					/>{/if}<ChevronDown class="size-3.5" />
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
