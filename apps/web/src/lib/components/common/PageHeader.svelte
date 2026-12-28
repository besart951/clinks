<script lang="ts">
	import type { Snippet } from 'svelte';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		title,
		about,
		context,
		actions,
	}: {
		title: string;
		/** What the page is for and how it works: behind the «i» next to the title, not as permanent text. */
		about?: string;
		/** A small switch right after the title, such as the field (Physio | Spitex). */
		context?: Snippet;
		actions?: Snippet;
	} = $props();
	const workspace = useWorkspace();
</script>

<!--
	One line as in the design: the title (18px), its «i», a context switch, and on the right the actions (view switch,
	primary action, «⋯»). They wrap below on a narrow screen.
-->
<header class="mb-4 flex max-md:mb-5 max-md:gap-y-3 flex-wrap items-center gap-x-3 max-[24rem]:gap-x-1.5 gap-y-2">
	<div class="min-w-0 flex-auto">
		<div class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2">
			<h1
				class="min-w-0 text-lg max-md:text-[1.375rem] max-[24rem]:text-xl max-md:leading-tight max-md:tracking-[-0.02em] [overflow-wrap:anywhere] leading-8 font-semibold tracking-tight"
			>
				{title}
			</h1>
			{#if about}<Toggletip label={workspace.t('ui.ws.help.about', { topic: title })}>
					<span class="whitespace-pre-line">{about}</span>
				</Toggletip>{/if}
			{#if context}
				<div
					class="ms-2 flex items-center empty:hidden max-[24rem]:ms-0 max-[24rem]:[&_button]:px-1 max-md:[&_[role=group]_button]:min-h-11"
				>
					{@render context()}
				</div>
			{/if}
		</div>
	</div>
	{#if actions}
		<div class="page-actions flex max-w-full flex-wrap items-center gap-2">{@render actions()}</div>
	{/if}
</header>

<style>
	@media (width < 48rem) and (pointer: coarse) {
		/* Extend the 24px help button towards the non-interactive title. Keep the field switch clear. */
		h1 + :global(.toggletip) {
			position: relative;
		}
		h1 + :global(.toggletip)::after {
			content: '';
			position: absolute;
			inset-block: -0.625rem;
			inset-inline: -1rem -0.25rem;
		}
	}

	@media (width < 48rem) {
		header:has(.page-actions > :global([role='tablist'])) {
			margin-block-end: 0.5rem;
		}
		.page-actions {
			min-width: 0;
			flex: 1 0 auto;
			justify-content: end;
		}
		.page-actions > :global([data-slot='button']) {
			min-height: 2.75rem;
			max-width: 100%;
			height: auto;
			white-space: normal;
			padding-block: 0.5rem;
			overflow-wrap: anywhere;
			border-radius: 0.625rem;
		}
		.page-actions > :global([data-slot='button']),
		.page-actions > :global([data-size^='icon']) {
			min-width: 2.75rem;
		}
		.page-actions > :global([data-variant='default']:not([data-size^='icon'])) {
			flex: 1 1 auto;
			gap: 0.5rem;
			font-weight: 600;
		}
	}
</style>
