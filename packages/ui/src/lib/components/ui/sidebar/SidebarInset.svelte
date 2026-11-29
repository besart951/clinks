<script lang="ts">
	import { getSidebarContext } from './context.svelte.js';
	import type { Snippet } from 'svelte';

	let { children, class: className = '' }: { children: Snippet; class?: string } = $props();
	const ctx = getSidebarContext();
</script>

<main
	class="flex-1 {className}"
	style:margin-left={!ctx.mobile && ctx.open ? `${ctx.width}px` : undefined}
	class:ml-14={!ctx.open && !ctx.mobile}
>
	{@render children()}
</main>
