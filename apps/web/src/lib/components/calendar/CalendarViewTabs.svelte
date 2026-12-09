<!--
	The calendar's views as tabs: the same appointments in another layout, so the panel below stays on this page.
	Selection by activation (Enter, Space, a click), because a new view changes the address and loads its layout;
	arrow keys only move focus. The selected tab is underlined, not only coloured. With a single view there is no
	tab row, just the content. Across the width on a phone, at their own width on a wide screen.
-->
<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import UsersIcon from '@lucide/svelte/icons/users';
	import ListIcon from '@lucide/svelte/icons/list';
	import Kanban from '@lucide/svelte/icons/square-kanban';
	import * as Tabs from '@clinks/ui/components/ui/tabs';
	import type { CalendarDisplay } from '#lib/features/calendar/calendar-views';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		displays,
		value,
		onchange,
		children,
	}: {
		displays: readonly CalendarDisplay[];
		value: CalendarDisplay;
		onchange: (display: CalendarDisplay) => void;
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

{#if displays.length > 1}
	<Tabs.Root {value} onValueChange={(next) => onchange(next as CalendarDisplay)} activationMode="manual">
		<Tabs.List
			variant="line"
			class="mb-3 flex w-full justify-start group-data-horizontal/tabs:h-auto gap-0 overflow-x-auto border-b md:w-fit md:border-b-0 print:hidden"
			aria-label={workspace.t('ui.ws.calendar.views')}
		>
			{#each displays as display (display)}
				{@const view = views[display]}
				<Tabs.Trigger
					value={display}
					class="min-h-11 flex-none gap-1.5 px-3 group-data-horizontal/tabs:after:bottom-0 group-data-horizontal/tabs:after:h-0 after:border-b-2 after:border-current after:bg-transparent max-md:flex-1 md:min-h-9"
				>
					<view.icon class="size-4" />{workspace.t(view.label)}
				</Tabs.Trigger>
			{/each}
		</Tabs.List>
		<Tabs.Content {value} class="min-w-0 outline-none">
			{@render children()}
		</Tabs.Content>
	</Tabs.Root>
{:else}
	{@render children()}
{/if}
