<script lang="ts">
	import { Command as CommandPrimitive } from 'bits-ui';
	import { cn } from '@clinks/ui/utils.js';

	let { ref = $bindable(null), class: className, children, ...restProps }: CommandPrimitive.ListProps = $props();
</script>

<CommandPrimitive.List
	bind:ref
	data-slot="command-list"
	class={cn(
		'no-scrollbar max-h-72 scroll-py-1 focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset outline-none overflow-x-hidden overflow-y-auto',
		className,
	)}
	tabindex={0}
	{...restProps}
>
	<CommandPrimitive.Viewport>{@render children?.()}</CommandPrimitive.Viewport>
</CommandPrimitive.List>
