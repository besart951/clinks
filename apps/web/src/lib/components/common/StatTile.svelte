<!--
	One key figure: what it counts, the value, and a line of context. One look for the start page, finance, insights
	and services. With `href` the whole tile leads to the list behind the figure.
-->
<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface Stat {
		label: string;
		linkLabel?: string;
		value: string;
		/** A small denominator after the value, e.g. «/7». */
		of?: string;
		sub?: string;
		/** `danger` and `warning` mark a figure that needs attention (overdue, open). */
		tone?: 'default' | 'warning' | 'danger';
		icon?: Component<{ class?: string }>;
	}
</script>

<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { href as link } from '#lib/navigation';

	let { stat, href }: { stat: Stat; href?: string } = $props();
	const tone = $derived(stat.tone ?? 'default');
	const toneClass = $derived(
		tone === 'danger'
			? 'text-destructive'
			: tone === 'warning'
				? 'text-amber-700 dark:text-amber-400'
				: 'text-muted-foreground',
	);
</script>

<div
	class="bg-card @container/stat relative grid min-w-0 content-start gap-0.5 rounded-xl border p-3 shadow-[var(--shadow-sm)] {href
		? 'hover:shadow-[var(--shadow-md)] has-[a:focus-visible]:ring-ring/50 transition-shadow has-[a:focus-visible]:ring-3'
		: ''}"
>
	<dt class="flex min-w-0 items-center gap-1.5 text-xs {toneClass}" class:pe-5={!!href && !!stat.linkLabel}>
		{#if stat.icon}<stat.icon class="size-3.5 shrink-0" />{/if}<span
			class="min-w-0 text-pretty [overflow-wrap:anywhere]"
		>
			{stat.label}
		</span>
	</dt>
	<dd
		class="min-w-0 wrap-anywhere text-base @min-[8.5rem]/stat:text-xl leading-7 font-semibold tracking-tight tabular-nums"
	>
		{#if href && stat.linkLabel}
			<a
				href={link(href)}
				aria-label={stat.linkLabel}
				class="absolute inset-0 scroll-mt-16 scroll-mb-24 rounded-xl outline-none"
			>
				<ChevronRight aria-hidden="true" class="absolute end-3 top-3.5 size-3.5 {toneClass}" />
			</a>
			<span aria-hidden="true">{stat.value}</span>
		{:else if href}
			<a href={link(href)} class="outline-none after:absolute after:inset-0 after:rounded-xl">{stat.value}</a>
		{:else}{stat.value}{/if}{#if stat.of}<span class="text-muted-foreground text-sm font-normal">
				{stat.of}
			</span>{/if}
	</dd>
	{#if stat.sub}<dd class="text-xs text-pretty wrap-anywhere {toneClass}">{stat.sub}</dd>{/if}
</div>
