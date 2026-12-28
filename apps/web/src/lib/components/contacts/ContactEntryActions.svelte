<script lang="ts" module>
	export interface EntryActions {
		/** Left out for entries that are replaced rather than edited (a relationship, a work relationship). */
		edit?: () => void;
		/** Left out when the entry cannot become the main one: it is, or it is the only one of its kind. */
		makeMain?: () => void;
		remove: () => void;
	}
</script>

<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Star from '@lucide/svelte/icons/star';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** What can be done with one entry of a list (a contact point, an address), behind one button per row. */
	let { id, name, actions }: { id: string; name: string; actions: EntryActions } = $props();
	const workspace = useWorkspace();
	/** The form that opens takes the focus; the menu must not take it back to its button. */
	let editing = false;

	function edit() {
		editing = true;
		actions.edit?.();
	}
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger {id}>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				class="touch-target"
				aria-label={workspace.t('ui.ws.entry.actions', { name })}
			>
				<Ellipsis class="size-4" />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content
		align="end"
		class="min-w-56"
		onCloseAutoFocus={(event) => {
			if (editing) event.preventDefault();
			editing = false;
		}}
	>
		{#if actions.edit}
			<DropdownMenu.Item onclick={edit}>
				<Pencil class="size-4" />{workspace.t('ui.ws.edit')}
			</DropdownMenu.Item>
		{/if}
		{#if actions.makeMain}
			<DropdownMenu.Item onclick={actions.makeMain}>
				<Star class="size-4" />{workspace.t('ui.ws.entry.make_main')}
			</DropdownMenu.Item>
		{/if}
		{#if actions.edit || actions.makeMain}<DropdownMenu.Separator />{/if}
		<DropdownMenu.Item variant="destructive" onclick={actions.remove}>
			<Trash2 class="size-4" />{workspace.t('ui.ws.entry.remove')}
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
