<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { Snippet } from 'svelte';

	/**
	 * A small filled pill for a chosen value. With `onremove`, a ✕ beside the text takes it away again; with
	 * `onopen`, the text itself is a button (for example to edit the value in place).
	 */
	let {
		removeLabel,
		openLabel,
		onremove,
		onopen,
		disabled = false,
		children,
	}: {
		removeLabel?: string;
		openLabel?: string;
		onremove?: () => void;
		onopen?: () => void;
		disabled?: boolean;
		children: Snippet;
	} = $props();
</script>

<span class="bg-secondary text-secondary-foreground inline-flex min-h-7 max-w-full items-center rounded-full text-xs">
	{#if onopen}<button
			type="button"
			class="hover:bg-muted min-w-0 truncate rounded-full py-1 ps-2.5 text-start {onremove ? 'pe-1' : 'pe-2.5'}"
			aria-label={openLabel}
			{disabled}
			onclick={onopen}
		>
			{@render children()}
		</button>{:else}<span class="min-w-0 truncate py-1 ps-2.5 {onremove ? 'pe-1' : 'pe-2.5'}">
			{@render children()}
		</span>{/if}
	{#if onremove}<button
			type="button"
			class="text-muted-foreground hover:text-foreground hover:bg-muted grid size-6 shrink-0 place-items-center rounded-full"
			aria-label={removeLabel}
			{disabled}
			onclick={onremove}
		>
			<X class="size-3" aria-hidden="true" />
		</button>{/if}
</span>
