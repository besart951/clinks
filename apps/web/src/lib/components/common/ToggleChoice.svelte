<script lang="ts" module>
	export interface ToggleOption {
		value: string;
		label: string;
		/** A colour dot before the label (a Tailwind background class); the label still names the option. */
		dot?: string;
	}
</script>

<script lang="ts">
	import * as ToggleGroup from '@clinks/ui/components/ui/toggle-group';

	/**
	 * One choice out of a few short options, all visible: the design system's toggle group (radios with arrow keys),
	 * named by its visible label. Choosing the selected option again keeps it, so there is always a value.
	 */
	let {
		choice,
		value,
		onchange,
	}: {
		choice: { id: string; label: string; options: ToggleOption[]; disabled?: boolean; wrap?: boolean };
		value: string;
		onchange: (value: string) => void;
	} = $props();
</script>

<div class="grid min-w-0 gap-2">
	<span id="{choice.id}-label" class="text-sm font-medium">{choice.label}</span>
	<ToggleGroup.Root
		id={choice.id}
		type="single"
		variant="outline"
		spacing={1}
		disabled={choice.disabled}
		aria-labelledby="{choice.id}-label"
		class="w-full flex-wrap"
		bind:value={() => value, (next) => next && next !== value && onchange(next)}
	>
		{#each choice.options as option (option.value)}
			<ToggleGroup.Item value={option.value} class={choice.wrap ? '' : 'flex-auto'}>
				{#if option.dot}<span class="size-2 shrink-0 rounded-full {option.dot}" aria-hidden="true"></span>{/if}
				{option.label}
			</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
