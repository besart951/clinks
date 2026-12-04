<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Switch } from '@clinks/ui/components/ui/switch';

	/**
	 * A switch with a title and a line of explanation, as one row of a bordered list (`divide-y`). Options that only
	 * matter in some states go in `children`, indented under the row; the caller decides when to show them.
	 */
	let {
		checked = $bindable(false),
		title,
		description,
		disabled = false,
		class: className = 'px-3 py-3',
		open = true,
		children,
	}: {
		checked?: boolean;
		title: string;
		description?: string;
		disabled?: boolean;
		/** Padding; a row nested in another row's `children` passes `''`. */
		class?: string;
		/** Whether `children` are shown, for example only while the switch is on. */
		open?: boolean;
		children?: Snippet;
	} = $props();
	const id = $props.id();
</script>

<div class="grid min-w-0 gap-3 {className}">
	<div class="flex min-w-0 items-start gap-3">
		<div class="grid min-w-0 flex-1 gap-0.5">
			<label for={id} class="text-sm font-medium">{title}</label>
			{#if description}<p id="{id}-hint" class="text-muted-foreground text-xs leading-relaxed">{description}</p>{/if}
		</div>
		<Switch {id} bind:checked {disabled} aria-describedby={description ? id + '-hint' : undefined} class="mt-0.5" />
	</div>
	{#if children && open}<div
			class="animate-[rise_var(--dur-2)_var(--ease-out)] ms-1 grid min-w-0 gap-3 border-s-2 ps-3"
		>
			{@render children()}
		</div>{/if}
</div>
