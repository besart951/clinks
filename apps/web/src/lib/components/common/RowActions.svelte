<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface RowAction {
		label: string;
		icon?: Component<{ class?: string }>;
		onselect: () => void;
		/** Deletes or ends something: listed last, apart and in red. */
		destructive?: boolean;
	}
</script>

<!--
	The actions of one list row behind «⋯», so the row reads calmly and «Löschen» is never its loudest control. A
	deletion that cannot be undone asks first (`ConfirmDialog`); one with «Rückgängig» in its toast does not.
-->
<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';

	let { label, actions }: { label: string; actions: RowAction[] } = $props();
	const regular = $derived(actions.filter((action) => !action.destructive));
	const destructive = $derived(actions.filter((action) => action.destructive));
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-sm" class="touch-target" aria-label={label}>
				<Ellipsis class="size-4" />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end">
		{#each regular as action (action.label)}
			<DropdownMenu.Item onclick={action.onselect}>
				{#if action.icon}<action.icon class="size-4" />{/if}{action.label}
			</DropdownMenu.Item>
		{/each}
		{#if regular.length && destructive.length}<DropdownMenu.Separator />{/if}
		{#each destructive as action (action.label)}
			<DropdownMenu.Item variant="destructive" onclick={action.onselect}>
				{#if action.icon}<action.icon class="size-4" />{/if}{action.label}
			</DropdownMenu.Item>
		{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
