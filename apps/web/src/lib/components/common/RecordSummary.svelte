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
	let { label, items, compact = false }: { compact?: boolean; label: string; items: SummaryItem[] } = $props();
	const box = $derived(
		compact
			? 'grid content-start gap-0.5 min-w-0 rounded-lg border max-md:rounded-xl max-md:px-3 max-md:py-2.5 px-2 py-1.5 text-start [overflow-wrap:anywhere]'
			: 'grid min-w-0 gap-0.5 rounded-lg border max-md:rounded-xl max-md:px-3 max-md:py-2.5 px-3 py-2 text-start',
	);
	const tones = {
		default: 'max-md:bg-card',
		warning:
			'border-[var(--warning)]/40 bg-[var(--warning)]/10 max-md:bg-[color-mix(in_srgb,var(--warning)_9%,var(--card))]',
	} as const satisfies Record<NonNullable<SummaryItem['tone']>, string>;
</script>

{#if items.length > 0}
	<section class="@container {compact ? 'mb-3' : 'mb-6'}" aria-label={label}>
		<ul
			class="grid gap-2 {compact
				? 'grid-cols-2 @2xl:grid-flow-col @2xl:auto-cols-fr @2xl:grid-cols-none'
				: 'grid-cols-1 @sm:grid-cols-2 @4xl:grid-cols-4'}"
		>
			{#each items as item (item.label)}
				{@const look = `${box} ${tones[item.tone ?? 'default']}`}
				<li class="grid min-w-0 {compact ? 'last:odd:@max-2xl:col-span-2' : ''}">
					{#snippet body()}
						<span class="text-muted-foreground flex items-center justify-between gap-1 text-xs max-md:text-[13px]">
							{item.label}{#if item.href}<ChevronRight class="size-4 shrink-0" aria-hidden="true" />{/if}
						</span>
						<span class="text-sm font-medium" class:text-balance={compact} class:truncate={!compact}>{item.value}</span>
						{#if item.detail}<span
								class="text-xs {item.onclick ? 'text-primary font-medium' : 'text-muted-foreground'}"
								class:truncate={!compact}
							>
								{item.detail}
							</span>{/if}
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
