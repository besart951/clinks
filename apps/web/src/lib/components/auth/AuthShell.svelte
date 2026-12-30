<script lang="ts">
	import type { Snippet } from 'svelte';
	import Link2 from '@lucide/svelte/icons/link-2';
	import { useWorkspace } from '#lib/workspace.svelte';
	import LocalePicker from '#lib/components/common/LocalePicker.svelte';

	let {
		title,
		description,
		children,
		footer,
	}: { title: string; description?: string; children: Snippet; footer?: Snippet } = $props();
	const workspace = useWorkspace();
</script>

<svelte:head><title>{title} · CLinks</title></svelte:head>

{#snippet brand()}
	<div class="flex min-w-0 items-center gap-2 font-semibold tracking-tight">
		<span
			class="bg-foreground text-background max-md:bg-primary max-md:text-primary-foreground max-md:size-10 max-md:rounded-xl grid size-8 shrink-0 place-items-center rounded-lg"
		>
			<Link2 class="size-4" aria-hidden="true" />
		</span>
		<span class="text-sm max-md:text-base wrap-anywhere">{workspace.t('ui.ws.auth.brand')}</span>
	</div>
{/snippet}

<div
	class="mobile-page bg-background mx-auto grid min-h-dvh max-w-6xl grid-cols-1 content-center gap-8 px-3 py-4 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,1fr)_minmax(25rem,30rem)] lg:gap-16 lg:px-12"
>
	<aside class="hidden min-w-0 flex-col justify-center gap-8 lg:flex">
		{@render brand()}
		<div class="max-w-md space-y-3">
			<p class="text-3xl leading-tight font-semibold tracking-tight">{workspace.t('ui.ws.auth.claim')}</p>
			<p class="text-muted-foreground leading-relaxed">{workspace.t('ui.ws.auth.claim_text')}</p>
		</div>
		<ul class="text-muted-foreground grid max-w-md grid-cols-2 gap-3 border-t pt-6 text-sm">
			{#each ['contacts', 'calendar', 'mail', 'finance', 'planner', 'physio', 'spitex', 'documents'] as module (module)}
				<li class="flex min-w-0 items-center gap-2 wrap-anywhere">
					<span class="bg-muted-foreground/60 size-1.5 shrink-0 rounded-full"></span>{workspace.t(
						`ui.ws.module.${module}`,
					)}
				</li>
			{/each}
		</ul>
	</aside>
	<main class="mx-auto w-full min-w-0 max-w-[30rem] space-y-3 max-md:space-y-5 wrap-anywhere">
		<div class="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
			<div class="lg:hidden">{@render brand()}</div>
			<LocalePicker look="code" />
		</div>
		<div class="bg-card mobile-panel rounded-[var(--detail-radius)] border">
			<header class="space-y-1 border-b px-4 py-4 sm:px-6">
				<h1 class="text-xl font-semibold tracking-tight">{title}</h1>
				{#if description}<p class="text-muted-foreground text-sm">{description}</p>{/if}
			</header>
			<div class="space-y-4 p-4 sm:p-6">{@render children()}</div>
			{#if footer}<div class="text-muted-foreground border-t px-4 py-3 text-center text-sm">
					{@render footer()}
				</div>{/if}
		</div>
	</main>
</div>
