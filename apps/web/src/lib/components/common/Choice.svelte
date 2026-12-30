<script lang="ts" module>
	export interface ChoiceOption {
		value: string;
		label: string;
	}
</script>

<script lang="ts">
	import type { PickerField } from './picker-field.ts';
	import SearchPicker from './SearchPicker.svelte';
	import * as Select from '@clinks/ui/components/ui/select';

	let {
		value = $bindable(''),
		options,
		field = {},
		onchange,
	}: {
		value?: string;
		options: ChoiceOption[];
		field?: PickerField & {
			searchable?: boolean;
			/** A disabled select still displays the stored option. */
			disabled?: boolean;
		};
		onchange?: (value: string) => void;
	} = $props();
	const {
		id,
		placeholder = '',
		label,
		class: className = 'w-full',
		size = 'default',
		invalid = false,
		searchable = false,
		disabled = false,
	} = $derived(field);

	const selected = $derived(options.find((option) => option.value === value)?.label ?? placeholder);
</script>

{#if (searchable || options.length > 8) && !disabled}
	<SearchPicker
		{field}
		{value}
		source={{ options }}
		onchange={(next) => {
			value = next;
			onchange?.(next);
		}}
	/>
{:else}
	<Select.Root type="single" bind:value {disabled} onValueChange={(next) => onchange?.(next)}>
		<Select.Trigger {id} class={className} {size} aria-label={label} aria-invalid={invalid || undefined}>
			<span data-slot="select-value" class:text-muted-foreground={!value}>{selected}</span>
		</Select.Trigger>
		<Select.Content class="max-w-[calc(100vw-1rem)]">
			{#each options as option (option.value)}
				<Select.Item
					value={option.value}
					label={option.label}
					class="[&>span:last-child]:whitespace-normal [&>span:last-child]:wrap-anywhere"
				/>
			{/each}
		</Select.Content>
	</Select.Root>
{/if}
