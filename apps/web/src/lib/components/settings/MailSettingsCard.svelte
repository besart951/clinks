<script lang="ts">
	import type { Snippet } from 'svelte';
	import type Mail from '@lucide/svelte/icons/mail';
	import * as Card from '@clinks/ui/components/ui/card';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		section,
		status,
		children,
	}: {
		section: { id: string; title: string; icon: typeof Mail; description: string };
		status?: string | number;
		children: Snippet;
	} = $props();
	const workspace = useWorkspace();
</script>

<Card.Root
	id={section.id}
	size="sm"
	class="scroll-mt-16 rounded-[var(--detail-radius)] border pt-0 ring-0 md:scroll-mt-4"
>
	<header class="flex min-h-11 flex-wrap items-center gap-2 border-b px-3 py-1.5 max-md:[&>.toggletip]:size-11">
		<h2
			class="flex min-w-0 items-center gap-2 text-[length:var(--detail-title)] font-semibold [overflow-wrap:anywhere]"
		>
			<section.icon class="size-4 shrink-0" aria-hidden="true" />{section.title}
		</h2>
		<Toggletip label={workspace.t('ui.ws.help.about', { topic: section.title })}>{section.description}</Toggletip>
		{#if status !== undefined}<span
				class="text-muted-foreground ms-auto max-w-full text-xs tabular-nums [overflow-wrap:anywhere]"
			>
				{status}
			</span>{/if}
	</header>
	<Card.Content class="@container min-w-0 space-y-3">{@render children()}</Card.Content>
</Card.Root>
