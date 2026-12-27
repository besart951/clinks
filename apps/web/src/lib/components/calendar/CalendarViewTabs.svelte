<!--
	The calendar's views as tabs: the same appointments in another layout, so the panel below stays on this page.
	Selection by activation (Enter, Space, a click), because a new view changes the address and loads its layout;
	arrow keys only move focus. A segmented switch as in the design: the selected segment is raised with a border, and
	underlined in forced colours. The page places the switch through `header` (in its header on a wide screen,
	across the width on a phone); with a single view there is no switch, just the content.
-->
<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import UsersIcon from '@lucide/svelte/icons/users';
	import ListIcon from '@lucide/svelte/icons/list';
	import Kanban from '@lucide/svelte/icons/square-kanban';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import { isDisplay, type CalendarDisplay } from '#lib/features/calendar/calendar-views';
	import type { CalendarModel } from '#lib/features/calendar/calendar.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		displays,
		model,
		header,
		children,
	}: {
		displays: readonly CalendarDisplay[];
		/** Shows and changes the view on display. */
		model: Pick<CalendarModel, 'display' | 'setDisplay'>;
		/** Renders the page's head with the switch where it belongs. */
		header: Snippet<[Snippet | undefined]>;
		children: Snippet;
	} = $props();
	const workspace = useWorkspace();
	const views = {
		calendar: { label: 'ui.ws.calendar.view_calendar', icon: CalendarDays },
		team: { label: 'ui.ws.calendar.view_resources', icon: UsersIcon },
		list: { label: 'ui.ws.calendar.view_list', icon: ListIcon },
		board: { label: 'ui.ws.calendar.view_board', icon: Kanban },
	} satisfies Record<CalendarDisplay, { label: string; icon: Component<{ class?: string }> }>;
</script>

{#snippet list()}
	<Tabs.List
		class="mobile-segments flex w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none] group-data-horizontal/tabs:h-auto md:w-fit print:hidden"
		aria-label={workspace.t('ui.ws.calendar.views')}
	>
		{#each displays as display (display)}
			{@const view = views[display]}
			<Tabs.Trigger
				value={display}
				class="min-h-10 flex-none gap-1.5 px-2.5 text-[13px] max-md:flex-1 md:min-h-7 [&_svg]:opacity-70"
			>
				<view.icon class="hidden size-3.5 min-[24rem]:block" aria-hidden="true" />{workspace.t(view.label)}
			</Tabs.Trigger>
		{/each}
	</Tabs.List>
{/snippet}

{#if displays.length > 1}
	<Tabs.Root
		class="max-md:gap-0"
		value={model.display}
		onValueChange={(next) => isDisplay(next) && model.setDisplay(next)}
		activationMode="manual"
	>
		{@render header(list)}
		<Tabs.Content value={model.display} tabindex={-1} class="min-w-0">
			{@render children()}
		</Tabs.Content>
	</Tabs.Root>
{:else}
	{@render header(undefined)}
	{@render children()}
{/if}
