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
	data-slot="sheet-header"
	class={cn('gap-0.5 p-4 pe-12 flex min-w-0 flex-col [overflow-wrap:anywhere]', className)}
	{...restProps}
>
	{@render children?.()}
</div>
