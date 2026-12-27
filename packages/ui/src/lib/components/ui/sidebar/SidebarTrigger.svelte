<script lang="ts">
	import { getSidebarContext } from './context.svelte.js';
	import { Button } from '../button/index.js';
	import { Menu } from '@lucide/svelte';

	let { label }: { label: string } = $props();
	const ctx = getSidebarContext();
</script>

<Button
	variant="ghost"
	size="icon"
	class="size-8 max-md:size-11"
	onclick={(event) => ctx.toggle(event.currentTarget)}
	aria-haspopup={ctx.mobile ? 'dialog' : undefined}
	aria-expanded={ctx.open}
	aria-label={label}
>
	<Menu class="size-4 max-md:size-5" aria-hidden="true" />
</Button>
