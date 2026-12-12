<script lang="ts" module>
	export interface SummaryItem {
		label: string;
		value: string;
		detail?: string;
		/** Something to act on, e.g. a missing prescription: tinted, never only by colour (the value says it). */
		tone?: 'default' | 'warning';
		href?: string;
		onclick?: () => void;
	}
</script>

<!--
	What a file needs at a glance, right under its header: the next appointment, what is missing or due. On a phone
	it sits above the sections, so none of it waits at the end of the page.
-->
<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	let { label, items }: { label: string; items: SummaryItem[] } = $props();
	const box = 'grid min-w-0 gap-0.5 rounded-lg border px-3 py-2 text-start';
	const tones = {
		default: '',
		warning: 'border-[var(--warning)]/40 bg-[var(--warning)]/10',
	} as const satisfies Record<NonNullable<SummaryItem['tone']>, string>;
</script>

{#if items.length > 0}
	<section class="@container mb-6" aria-label={label}>
		<ul class="grid grid-cols-1 gap-2 @sm:grid-cols-2 @4xl:grid-cols-4">
			{#each items as item (item.label)}
				{@const look = `${box} ${tones[item.tone ?? 'default']}`}
				<li class="grid">
					{#snippet body()}
						<span class="text-muted-foreground flex items-center justify-between gap-1 text-xs">
							{item.label}{#if item.href}<ChevronRight class="size-4 shrink-0" aria-hidden="true" />{/if}
						</span>
						<span class="truncate text-sm font-medium">{item.value}</span>
						{#if item.detail}<span class="text-muted-foreground truncate text-xs">{item.detail}</span>{/if}
					{/snippet}
					{#if item.href}<a class="{look} hover:bg-accent" href={item.href}>{@render body()}</a>
					{:else if item.onclick}<button type="button" class="{look} hover:bg-accent" onclick={item.onclick}>
							{@render body()}
						</button>
					{:else}<div class={look}>{@render body()}</div>{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}
