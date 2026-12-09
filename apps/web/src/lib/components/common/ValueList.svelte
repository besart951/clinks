<!--
	Values someone may read but not change, as a description list: label above, value as plain text. Empty values are
	left out, so the list shows what is there rather than a column of dashes. `long` text (a description, notes)
	keeps its line breaks and takes the whole row; `content` renders a value that is more than text (a list, a link).
-->
<script lang="ts" module>
	import type { Snippet } from 'svelte';

	export interface ValueItem {
		label: string;
		value?: string | null;
		long?: boolean;
		content?: Snippet;
	}
</script>

<script lang="ts">
	let { items, columns = 1 }: { items: ValueItem[]; columns?: 1 | 2 } = $props();
	const shown = $derived(items.filter((item) => item.content || item.value));
</script>

{#if shown.length > 0}
	<dl class="grid gap-x-4 gap-y-3 text-sm {columns === 2 ? 'grid-cols-2' : ''}">
		{#each shown as item (item.label)}
			<div class="grid min-w-0 content-start gap-0.5 {item.long ? 'col-span-full' : ''}">
				<dt class="text-muted-foreground text-xs">{item.label}</dt>
				<dd class="min-w-0 break-words {item.long ? 'whitespace-pre-line' : ''}">
					{#if item.content}{@render item.content()}{:else}{item.value}{/if}
				</dd>
			</div>
		{/each}
	</dl>
{/if}
