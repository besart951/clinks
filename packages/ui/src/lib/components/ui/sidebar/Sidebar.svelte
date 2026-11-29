<script lang="ts">
	import { getSidebarContext } from './context.svelte.js';
	import * as Sheet from '../sheet/index.js';
	import type { Snippet } from 'svelte';

	let {
		children,
		id,
		label,
		class: className = '',
	}: { children: Snippet; id?: string; label: string; class?: string } = $props();
	const ctx = getSidebarContext();
</script>

{#if ctx.mobile}
	<Sheet.Root bind:open={ctx.open}>
		<Sheet.Content
			{id}
			side="left"
			showCloseButton={false}
			aria-describedby={undefined}
			class="bg-sidebar text-sidebar-foreground w-72 max-w-full gap-0 overflow-y-auto {className}"
		>
			<Sheet.Title class="sr-only">{label}</Sheet.Title>
			{@render children()}
		</Sheet.Content>
	</Sheet.Root>
{:else}
	<aside
		{id}
		class="bg-sidebar text-sidebar-foreground border-sidebar-border fixed inset-y-0 left-0 z-30 flex flex-col border-r {className}"
		style:width={ctx.open ? `${ctx.width}px` : undefined}
		class:w-14={!ctx.open}
	>
		{@render children()}
	</aside>
{/if}
