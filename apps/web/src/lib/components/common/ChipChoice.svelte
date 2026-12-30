<script lang="ts" generics="Item extends { key: string }">
	import type { Snippet } from 'svelte';

	/** A row of chips to pick one item, e.g. a board column or a role on a phone; scrolls sideways when long. */
	let {
		group,
		selection,
		chip,
		ref = $bindable(),
	}: {
		group: { label: string; items: readonly Item[] };
		selection: { selected: string | null; onselect: (item: Item, index: number) => void };
		chip: Snippet<[Item]>;
		ref?: HTMLElement;
	} = $props();
	const { items, label } = $derived(group);
	const { selected, onselect } = $derived(selection);
</script>

<div bind:this={ref} class="flex gap-1 overflow-x-auto" role="group" aria-label={label}>
	{#each items as item, index (item.key)}
		<button
			type="button"
			class="flex min-h-9 max-md:min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors {selected ===
			item.key
				? 'border-foreground bg-foreground text-background max-md:bg-primary max-md:text-primary-foreground max-md:border-primary'
				: 'text-muted-foreground hover:text-foreground max-md:bg-card'}"
			aria-pressed={selected === item.key}
			onclick={() => onselect(item, index)}
		>
			{@render chip(item)}
		</button>
	{/each}
</div>
