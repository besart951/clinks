<!--
	A time grid's column head (vertical) or row label (horizontal): the page's own `head` if it has one, else the day
	as in the design (weekday small above its number, today in a circle), a link or the plain label; what the column
	holds without a time (`allDay`) sits under it. A button to hide the column shows on hover and focus.
-->
<script lang="ts">
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import type { GridColumn, GridView } from '#lib/features/calendar/grid-types';

	let { column, view, labelWidth }: { column: GridColumn; view: GridView; labelWidth: number } = $props();
</script>

{#if view.head}{@render view.head(column, labelWidth)}{:else}
	{#if column.hide}
		<!-- Shown on hover and keyboard focus; always on touch screens, which cannot hover. -->
		<button
			type="button"
			class="text-muted-foreground hover:text-foreground hover:bg-accent absolute end-1 top-1 grid size-8 place-items-center rounded-md border pointer-coarse:size-11 opacity-0 transition-opacity group-hover/head:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
			aria-label={column.hide.label}
			title={column.hide.label}
			onclick={column.hide.run}
		>
			<EyeOff class="size-3.5" />
		</button>
	{/if}
	{#if column.day}
		<p class="grid justify-items-center gap-0.5 leading-none {column.hide ? 'pe-8 pointer-coarse:pe-10' : ''}">
			<span
				class="text-[11px] font-medium {column.highlight ? 'text-primary' : 'text-muted-foreground'}"
				aria-hidden="true"
			>
				{column.day.weekday}
			</span>
			<span
				class="grid size-7 place-items-center rounded-full text-[15px] font-semibold tabular-nums {column.highlight
					? 'bg-primary text-primary-foreground'
					: 'text-foreground'}"
				aria-hidden="true"
			>
				{column.day.number}
			</span>
			<span class="sr-only">{column.label}</span>
		</p>
	{:else if column.href}
		<a
			class="block hover:underline max-md:relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-top-1 max-md:after:h-11"
			href={column.href}
		>
			<span class="block truncate">{column.label}</span>
		</a>
	{:else}
		<p class="truncate">{column.label}</p>
	{/if}
	{#if column.sublabel}<p class="text-muted-foreground truncate text-xs font-normal">{column.sublabel}</p>{/if}
{/if}
{#if view.allDay}<div class="mt-1">{@render view.allDay(column)}</div>{/if}
