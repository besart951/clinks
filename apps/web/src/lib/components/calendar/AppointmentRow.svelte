<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	/** One group of the appointment form behind its icon; the icons form a column, so the groups read apart. */
	let { icon: Icon, children }: { icon?: Component<{ class?: string }>; children: Snippet } = $props();
</script>

<div class="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3">
	<span class="text-muted-foreground pt-0.5" aria-hidden="true">
		{#if Icon}<Icon class="size-4" />{/if}
	</span>
	<div class="grid min-w-0 gap-3">{@render children()}</div>
</div>
