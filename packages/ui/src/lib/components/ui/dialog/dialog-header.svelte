<script lang="ts">
	import { cn, type WithElementRef } from '@clinks/ui/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div
	bind:this={ref}
	data-slot="dialog-header"
	class={cn('gap-2 flex min-w-0 flex-col pe-8 [overflow-wrap:anywhere]', className)}
	{...restProps}
>
	{@render children?.()}
</div>
