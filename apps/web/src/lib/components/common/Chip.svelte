<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';

	interface ChipAction {
		/** What a screen reader hears for the button. */
		label: string;
		run: () => void;
	}

	/**
	 * A small filled pill for a chosen value. With `remove`, a ✕ beside the text takes it away again; with `open`, the
	 * text itself is a button (for example to edit the value in place). In a disabled fieldset both buttons are too.
	 */
	let { remove, open, children }: { remove?: ChipAction; open?: ChipAction; children: Snippet } = $props();
</script>

<span class="bg-secondary text-secondary-foreground inline-flex min-h-7 max-w-full items-center rounded-full text-xs">
	{#if open}<button
			type="button"
			class="hover:bg-muted min-w-0 truncate rounded-full py-1 ps-2.5 text-start {remove ? 'pe-1' : 'pe-2.5'}"
			aria-label={open.label}
			onclick={open.run}
		>
			{@render children()}
		</button>{:else}<span class="min-w-0 truncate py-1 ps-2.5 {remove ? 'pe-1' : 'pe-2.5'}">
			{@render children()}
		</span>{/if}
	{#if remove}<button
			type="button"
			class="text-muted-foreground hover:text-foreground hover:bg-muted grid size-6 shrink-0 place-items-center rounded-full"
			aria-label={remove.label}
			onclick={remove.run}
		>
			<X class="size-3" aria-hidden="true" />
		</button>{/if}
</span>
