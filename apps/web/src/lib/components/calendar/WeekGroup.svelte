<script lang="ts">
	import { tick } from 'svelte';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import type { PositionedAppointment } from '@clinks/domain/layout';
	import type { GridColumn } from '#lib/features/calendar/grid-types';
	import type { TimeGridModel } from '#lib/features/calendar/time-grid.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import GridBlock from './GridBlock.svelte';

	let {
		grid,
		column,
		group,
		activeId,
	}: {
		activeId: string | undefined;
		grid: TimeGridModel;
		column: GridColumn;
		group: { items: PositionedAppointment[]; end: number };
	} = $props();
	const workspace = useWorkspace();
	let open = $state(false);
	let expanded = $state(false);
	const first = $derived(group.items[0]!);
	const box = $derived(grid.scale.place(first.top, group.end - first.top));
	const count = $derived(workspace.t('ui.ws.calendar.appointment_count', { count: group.items.length }));
	async function choose(item: PositionedAppointment) {
		open = false;
		await tick();
		grid.handlers.open(item.appointment);
	}
</script>

{#if expanded}
	{#each group.items as item (item.appointment.id)}<GridBlock
			{grid}
			{column}
			{item}
			active={item.appointment.id === activeId}
		/>{/each}
{:else}
	<Dialog.Root bind:open>
		<Dialog.Trigger
			data-week-group
			data-entry-id={first.appointment.id}
			tabindex={group.items.some((item) => item.appointment.id === activeId) ? 0 : -1}
			class="bg-accent text-foreground border-border absolute z-[3] overflow-hidden rounded-md border px-1 text-left text-xs font-semibold"
			style="top: {box.top}; height: {box.height}; left: {box.left}; width: {box.width}"
		>
			<span class="block truncate">{count}</span>
			<span class="text-muted-foreground block tabular-nums">{workspace.i18n.time(first.appointment.start)}</span>
		</Dialog.Trigger>
		<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="max-h-[85dvh] overflow-y-auto">
			<Dialog.Header>
				<Dialog.Title>{count}</Dialog.Title><Dialog.Description>{column.label}</Dialog.Description>
			</Dialog.Header>
			<div class="divide-y">
				{#each group.items as item (item.appointment.id)}
					{@const a = item.appointment}
					<button
						type="button"
						class="hover:bg-muted block w-full rounded-md p-3 text-left text-sm [overflow-wrap:anywhere]"
						onclick={() => choose(item)}
					>
						<span class="block font-semibold" class:line-through={a.status === 'cancelled'}>
							{grid.handlers.label?.(a) ?? a.title}
						</span>
						<span class="text-muted-foreground tabular-nums">
							{workspace.i18n.time(a.start)}–{workspace.i18n.time(a.end)} · {grid.handlers.assignee(a) ??
								workspace.t('ui.ws.calendar.open_short')}
						</span>
					</button>
				{/each}
			</div>
			{#if grid.editable}
				<button
					type="button"
					class="hover:bg-muted rounded-md border p-2 text-sm"
					onclick={() => {
						open = false;
						expanded = true;
					}}
				>
					{workspace.t('ui.ws.calendar.show_separate')}
				</button>
			{/if}
		</Dialog.Content>
	</Dialog.Root>
{/if}
