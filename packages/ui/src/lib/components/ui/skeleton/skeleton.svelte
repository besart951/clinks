<script lang="ts">
	import { cn, type WithElementRef, type WithoutChildren } from '@clinks/ui/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: WithoutChildren<WithElementRef<HTMLAttributes<HTMLDivElement>>> = $props();
</script>

<div
	bind:this={ref}
	data-slot="skeleton"
	class={cn('bg-muted rounded-md motion-safe:animate-pulse', className)}
	{...restProps}
></div>
