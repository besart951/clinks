<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * One entry of a contact list (a contact point, an address, a relationship, a work relationship), all laid out
	 * alike: the value on top, what it is below, its menu at the end.
	 */
	let {
		value,
		caption,
		actions,
	}: {
		value: Snippet;
		/** Muted line under the value: channel and context, the kind of relationship, the function. */
		caption?: Snippet;
		actions?: Snippet;
	} = $props();
</script>

<div class="flex min-h-10 items-center gap-2 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-y-0">
	<div class="min-w-0 flex-1 max-md:contents">
		<p class="font-medium [overflow-wrap:anywhere]">{@render value()}</p>
		{#if caption}<p
				class="text-muted-foreground text-[13px] [overflow-wrap:anywhere] max-md:row-start-2 max-md:col-span-full max-md:text-sm"
			>
				{@render caption()}
			</p>{/if}
	</div>
	{#if actions}{@render actions()}{/if}
</div>
