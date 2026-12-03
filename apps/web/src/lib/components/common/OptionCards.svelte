<script lang="ts" module>
	export interface OptionCard {
		value: string;
		title: string;
		/** What choosing it means, under the title. */
		hint?: string;
		/** A short fact beside the title, e.g. where the data lies. */
		badge?: string;
	}

	export interface OptionCardGroup {
		legend: string;
		/** The surrounding heading already says it: keep the legend for assistive technology only. */
		legendHidden?: boolean;
		options: OptionCard[];
		/** Two cards beside each other from tablet width; one column otherwise. */
		columns?: 1 | 2;
		/** The choice is shown but locked, e.g. while a step is being carried out. */
		disabled?: boolean;
		required?: boolean;
		/** An error message's id that describes the whole group. */
		describedBy?: string;
	}
</script>

<script lang="ts">
	/**
	 * One choice out of a few, each with room for an explanation: real radio inputs in a fieldset, so arrow keys,
	 * form validation and the group's name come from the browser. The card around a radio is its label.
	 */
	let {
		group,
		value = $bindable(''),
		onchange,
	}: { group: OptionCardGroup; value?: string; onchange?: (value: string) => void } = $props();
	const id = $props.id();

	function choose(next: string) {
		value = next;
		onchange?.(next);
	}
</script>

<fieldset
	class="grid min-w-0 gap-2 {group.columns === 2 ? 'sm:grid-cols-2 sm:gap-3' : ''}"
	disabled={group.disabled}
	aria-describedby={group.describedBy}
>
	<legend class={group.legendHidden ? 'sr-only' : 'mb-2 text-sm font-medium'}>{group.legend}</legend>
	{#each group.options as option, index (option.value)}
		{@const describedBy = [option.badge ? `${id}-${index}-badge` : '', option.hint ? `${id}-${index}-hint` : '']
			.filter(Boolean)
			.join(' ')}
		<label
			class="has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-ring/50 hover:bg-muted/50 flex min-h-11 cursor-pointer gap-3 rounded-lg border p-3 text-sm has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:ring-[3px]"
		>
			<input
				type="radio"
				name={id}
				value={option.value}
				class="accent-primary mt-0.5 size-4 shrink-0"
				checked={value === option.value}
				required={group.required}
				aria-labelledby="{id}-{index}-title"
				aria-describedby={describedBy || undefined}
				onchange={() => choose(option.value)}
			/>
			<span class="min-w-0 flex-1">
				<span class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
					<span id="{id}-{index}-title" class="min-w-0 font-medium [overflow-wrap:anywhere]">{option.title}</span>
					{#if option.badge}<span
							id="{id}-{index}-badge"
							class="text-muted-foreground rounded-full border px-2 py-0.5 text-xs font-normal"
						>
							{option.badge}
						</span>{/if}
				</span>
				{#if option.hint}<span id="{id}-{index}-hint" class="text-muted-foreground mt-0.5 block">
						{option.hint}
					</span>{/if}
			</span>
		</label>
	{/each}
</fieldset>
