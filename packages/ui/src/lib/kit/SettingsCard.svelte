<script lang="ts">
	import type { Snippet } from 'svelte';
	import Toggletip from './Toggletip.svelte';

	let {
		card,
		actions,
		children,
	}: {
		/**
		 * `titleId`: an own id for the title, when a control inside the card takes its name from it.
		 * `help`: an explanation most readers do not need every time, behind an «i» next to the title.
		 */
		card: { title: string; description?: string; titleId?: string; help?: { label: string; text: string } };
		actions?: Snippet;
		children: Snippet;
	} = $props();
	// The card is a named region, so assistive technology and tests find it by its title.
	const generatedId = $props.id();
	const titleId = $derived(card.titleId ?? generatedId);
</script>

<section
	class="bg-card text-card-foreground rounded-xl border p-4 max-md:rounded-[var(--detail-radius)] shadow-[var(--shadow-sm)]"
	aria-labelledby={titleId}
>
	<header class="mb-3 flex items-start gap-3 max-md:flex-wrap max-md:border-b max-md:pb-3">
		<div class="min-w-0 flex-1 max-md:basis-40">
			<div class="flex items-center gap-1">
				<h2 id={titleId} class="text-[15px] max-md:text-base font-semibold">{card.title}</h2>
				{#if card.help}<Toggletip label={card.help.label}>{card.help.text}</Toggletip>{/if}
			</div>
			{#if card.description}<p class="text-muted-foreground mt-0.5 text-xs max-md:text-sm leading-relaxed">
					{card.description}
				</p>{/if}
		</div>
		{#if actions}{@render actions()}{/if}
	</header>
	{@render children()}
</section>
