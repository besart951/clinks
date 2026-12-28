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
	 * named by its label. Choosing the selected option again keeps it, so there is always a value.
	 * `segmented` draws one track with the chosen part raised; `pills` separate buttons, the chosen one filled.
	 * `quiet` keeps the label for assistive technology only, where the options speak for themselves.
	 */
	let {
		choice,
		value,
		onchange,
	}: {
		choice: {
			id: string;
			label: string;
			options: ToggleOption[];
			look?: 'segmented' | 'pills';
			disabled?: boolean;
			quiet?: boolean;
		};
		value: string;
		onchange: (value: string) => void;
	} = $props();
	const segmented = $derived(choice.look === 'segmented');
</script>

<div class="grid min-w-0 gap-1.5">
	<span id="{choice.id}-label" class={choice.quiet ? 'sr-only' : 'text-muted-foreground text-xs font-medium'}>
		{choice.label}
	</span>
	<ToggleGroup.Root
		id={choice.id}
		type="single"
		variant={segmented ? 'default' : 'outline'}
		size="sm"
		spacing={1}
		disabled={choice.disabled}
		aria-labelledby="{choice.id}-label"
		class={segmented
			? 'mobile-segments bg-muted max-w-full flex-wrap gap-0.5 rounded-xl p-1'
			: 'w-full flex-wrap gap-1.5'}
		bind:value={() => value, (next) => next && next !== value && onchange(next)}
	>
		{#each choice.options as option (option.value)}
			<ToggleGroup.Item
				value={option.value}
				class={segmented
					? 'text-muted-foreground data-[state=on]:bg-background data-[state=on]:text-foreground rounded-lg px-3.5 data-[state=on]:shadow-sm max-md:grow max-md:px-2'
					: 'touch-target text-muted-foreground data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground'}
			>
				{option.label}
			</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
