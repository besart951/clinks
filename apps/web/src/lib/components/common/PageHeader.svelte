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
<header class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
	<div class="min-w-0 flex-auto">
		<div class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2">
			<h1 class="min-w-0 text-lg [overflow-wrap:anywhere] leading-8 font-semibold tracking-tight">{title}</h1>
			{#if about}<Toggletip label={workspace.t('ui.ws.help.about', { topic: title })}>
					<span class="whitespace-pre-line">{about}</span>
				</Toggletip>{/if}
			{#if context}
				<div class="ms-2 flex items-center empty:hidden max-[22rem]:ms-0 max-[22rem]:[&_button]:px-1">
					{@render context()}
				</div>
			{/if}
		</div>
	</div>
	{#if actions}
		<div class="flex max-w-full flex-wrap items-center gap-2">{@render actions()}</div>
	{/if}
</header>
