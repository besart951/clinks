<script lang="ts" module>
	export interface DetailHeaderSpec {
		title: string;
		back?: { label: string; path: string };
		/** Muted facts under the title: age, insurer, language … */
		meta?: string[];
		badges?: string[];
		avatar?: { initials: string; hue: number };
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { getSidebarContext } from '@clinks/ui/components/ui/sidebar';
	import RecordBack from './RecordBack.svelte';

	let {
		header,
		actions,
		menu,
		details,
	}: { header: DetailHeaderSpec; actions?: Snippet; menu?: Snippet; details?: Snippet } = $props();
	const sidebar = getSidebarContext();
	const toolbar = $derived(sidebar.mobile && header.back);
</script>

{#if header.back}
	<RecordBack back={header.back} {menu} />
{/if}
<header class="mt-2 mb-6 flex flex-wrap items-center gap-4" data-record-heading={header.back ? '' : undefined}>
	{#if header.avatar}
		<span
			class="pav grid size-14 shrink-0 place-items-center rounded-2xl text-xl font-semibold"
			style:--h={header.avatar.hue}
			aria-hidden="true"
		>
			{header.avatar.initials}
		</span>
	{/if}
	<div class="identity grid min-w-56 flex-1 gap-1.5">
		<h1 class="wrap-anywhere text-xl leading-8 font-semibold tracking-tight">{header.title}</h1>
		{#if details}{@render details()}{:else if (header.meta?.length ?? 0) + (header.badges?.length ?? 0) > 0}
			<div class="facts text-muted-foreground flex flex-wrap items-center gap-2 text-[13px]">
				{#each header.meta ?? [] as fact (fact)}<span>{fact}</span>{/each}
				{#each header.badges ?? [] as badge (badge)}<span
						class="text-foreground rounded-md border px-1.5 py-px text-xs font-medium"
					>
						{badge}
					</span>{/each}
			</div>
		{/if}
	</div>
	{#if actions || (menu && !toolbar)}
		<div class="actions flex flex-wrap items-center gap-2 empty:hidden">
			{@render actions?.()}
			{#if !toolbar}{@render menu?.()}{/if}
		</div>
	{/if}
</header>

<style>
	@media (width < 48rem) {
		[data-record-heading] {
			container: record / inline-size;
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: 1.25rem 1rem;
			background: var(--card);
			border: 1px solid var(--border);
			border-radius: var(--detail-radius);
			box-shadow: var(--shadow-sm);
			padding: var(--detail-gap);
			margin-block: 0 1.25rem;
		}
		[data-record-heading] .pav {
			width: 4rem;
			height: 4rem;
			font-size: 1.5rem;
			border-radius: 1.25rem;
			background: hsl(calc(var(--h) - 15) 80% 95%);
			color: hsl(calc(var(--h) - 15) 54% 35%);
		}
		:global(.dark) [data-record-heading] .pav {
			background: hsl(var(--h) 32% 22%);
			color: hsl(var(--h) 55% 82%);
		}
		[data-record-heading] .identity {
			min-width: 0;
		}
		[data-record-heading] .identity:first-child,
		[data-record-heading] .actions {
			grid-column: 1 / -1;
		}
		[data-record-heading] h1 {
			font-size: clamp(1.25rem, 5.5vw, 1.3125rem);
			line-height: 1.3;
			letter-spacing: -0.015em;
		}
		/* A narrow record with large type still leaves a full word beside the initials. */
		@container record (width < 15rem) {
			[data-record-heading] .pav {
				width: 3rem;
				height: 3rem;
				border-radius: 1rem;
				font-size: 1.25rem;
			}
			[data-record-heading] h1 {
				font-size: 1.125rem;
			}
		}
		[data-record-heading] .facts span {
			font-size: 0.8125rem;
			line-height: 1.4;
			background: var(--muted);
			color: var(--muted-foreground);
			border: 0;
			border-radius: 0.5rem;
			padding: 0.125rem 0.5rem;
			overflow-wrap: anywhere;
		}
		[data-record-heading] .actions :global([data-slot='button']) {
			min-height: 2.75rem;
			height: auto;
			max-inline-size: 100%;
			white-space: normal;
			font-size: 0.9375rem;
			gap: 0.5rem;
			border-radius: 0.625rem;
		}
		[data-record-heading] .actions :global([data-variant='default']) {
			flex: 1 1 10rem;
			font-weight: 600;
			padding-block: 0.625rem;
		}
		[data-record-heading] .actions :global([data-variant='outline']) {
			flex: 1 1 auto;
		}
		[data-record-heading] .actions :global(a[href^='tel:']) {
			width: 2.75rem;
			background: var(--primary-soft);
			color: var(--primary);
		}
		[data-record-heading] .actions :global(svg) {
			width: 1.25rem;
			height: 1.25rem;
		}
	}
</style>
