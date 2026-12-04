<script lang="ts" module>
	export interface ToggleOption {
		value: string;
		label: string;
	}
</script>

<script lang="ts">
	import * as ToggleGroup from '@clinks/ui/components/ui/toggle-group';

	/**
	 * One choice out of a few short options, all visible: the design system's toggle group (radios with arrow keys),
	 * named by its label. Choosing the selected option again keeps it, so there is always a value. `quiet` keeps the
	 * label for assistive technology only, where the options speak for themselves (durations).
	 */
	let {
		choice,
		value,
		onchange,
	}: {
		choice: { id: string; label: string; options: ToggleOption[]; disabled?: boolean; quiet?: boolean };
		value: string;
		onchange: (value: string) => void;
	} = $props();
</script>

<div class="grid min-w-0 gap-2">
	<span id="{choice.id}-label" class={choice.quiet ? 'sr-only' : 'text-sm font-medium'}>{choice.label}</span>
	<ToggleGroup.Root
		id={choice.id}
		type="single"
		variant="outline"
		size="sm"
		spacing={1}
		disabled={choice.disabled}
		aria-labelledby="{choice.id}-label"
		class="w-full flex-wrap"
		bind:value={() => value, (next) => next && next !== value && onchange(next)}
	>
		{#each choice.options as option (option.value)}
			<ToggleGroup.Item value={option.value}>{option.label}</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
