<!--
	A small segmented row of buttons for one setting out of a few (Tag · Woche · Monat, Kompakt · Standard · Komfort):
	the chosen one is raised and pressed (`aria-pressed`), outlined in forced colours; `null` presses none. Nothing renders
	for fewer than two.
-->
<script lang="ts" generics="T extends string">
	let {
		label,
		options,
		value,
		onchange,
	}: {
		label: string;
		options: readonly { value: T; label: string }[];
		value: T | null;
		onchange: (value: T) => void;
	} = $props();
</script>

{#if options.length > 1}
	<div class="bg-muted inline-flex shrink-0 rounded-lg p-0.5" role="group" aria-label={label}>
		{#each options as option (option.value)}
			<button
				type="button"
				class="touch-padding max-md:min-h-9 text-muted-foreground hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground min-h-7 rounded-md border border-transparent px-2.5 text-xs font-medium transition-colors aria-pressed:border-border aria-pressed:shadow-xs pointer-coarse:min-h-9 forced-colors:aria-pressed:outline-2"
				aria-pressed={value === option.value}
				onclick={() => onchange(option.value)}
			>
				{option.label}
			</button>
		{/each}
	</div>
{/if}
