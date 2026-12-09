<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { href } from '#lib/navigation';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	interface Crumb {
		label: string;
		path?: string;
	}

	let {
		title,
		description,
		help,
		crumbs = [],
		context,
		actions,
	}: {
		title: string;
		/** What the page is for; with `help`, both sit behind the «i» next to the title, not as permanent text. */
		description?: string;
		/** How the page works. */
		help?: string;
		crumbs?: Crumb[];
		/** A small switch right after the title, such as the field (Physio | Spitex). */
		context?: Snippet;
		actions?: Snippet;
	} = $props();
	const workspace = useWorkspace();
	/** The head stays one calm line: what the page is and how it works open on demand. */
	const about = $derived([description, help].filter(Boolean).join('\n\n'));
</script>

<!--
	One line as in the design: the title (18px), its «i», a context switch, and on the right the actions (view switch,
	primary action, «⋯»). They wrap below on a narrow screen.
-->
<header class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
	<div class="min-w-0 flex-1 space-y-0.5">
		{#if crumbs.length > 0}
			<nav aria-label="Breadcrumb" class="text-muted-foreground flex flex-wrap items-center gap-1 text-xs">
				{#each crumbs as crumb, index (index)}
					{#if crumb.path}
						<a class="hover:text-foreground" href={href(crumb.path)}>{crumb.label}</a>
					{:else}
						<span aria-current="page">{crumb.label}</span>
					{/if}
					{#if index < crumbs.length - 1}<ChevronRight class="size-3" aria-hidden="true" />{/if}
				{/each}
			</nav>
		{/if}
		<div class="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2">
			<h1 class="truncate text-lg leading-8 font-semibold tracking-tight">{title}</h1>
			{#if about}<Toggletip label={workspace.t('ui.ws.help.about', { topic: title })}>
					<span class="whitespace-pre-line">{about}</span>
				</Toggletip>{/if}
			{#if context}<div class="ms-2 flex items-center">{@render context()}</div>{/if}
		</div>
	</div>
	{#if actions}
		<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>
	{/if}
</header>
