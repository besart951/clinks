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
	class="h-8 w-8"
	onclick={(event) => ctx.toggle(event.currentTarget)}
	aria-haspopup={ctx.mobile ? 'dialog' : undefined}
	aria-expanded={ctx.open}
	aria-label={label}
>
	<Menu class="h-4 w-4" />
</Button>
