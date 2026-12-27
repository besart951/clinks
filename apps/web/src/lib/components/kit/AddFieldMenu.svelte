<script lang="ts" generics="Key extends string">
	import Plus from '@lucide/svelte/icons/plus';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		options,
		onadd,
		id,
	}: {
		options: readonly { key: Key; label: string }[];
		onadd: (key: Key) => void;
		/** Lets a field that is taken away again hand the focus back here. */
		id?: string;
	} = $props();
	const workspace = useWorkspace();
	let focusAdded = false;

	function add(key: Key) {
		focusAdded = true;
		onadd(key);
	}
</script>

{#if options.length > 0}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger {id}>
			{#snippet child({ props })}
				<button
					{...props}
					type="button"
					class="text-muted-foreground hover:bg-accent hover:text-foreground mt-0.5 inline-flex h-8 max-md:min-h-11 max-md:px-0 max-md:text-primary max-md:text-sm items-center gap-1.5 justify-self-start rounded-md px-2 text-[13px]"
				>
					<Plus class="size-3.5" />{workspace.t('ui.ws.inline.add_field')}
				</button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content
			align="start"
			class="max-h-64 min-w-48 overflow-y-auto"
			onCloseAutoFocus={(event) => {
				if (focusAdded) event.preventDefault();
				focusAdded = false;
			}}
		>
			{#each options as field (field.key)}
				<DropdownMenu.Item onclick={() => add(field.key)}>{field.label}</DropdownMenu.Item>
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
