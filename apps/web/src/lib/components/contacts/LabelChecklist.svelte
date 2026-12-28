<script lang="ts">
	import { Checkbox } from '@clinks/ui/components/ui/checkbox';
	import type { LabelId } from '@clinks/domain/ids';
	import { chooseLabel, type LabelCatalog } from '#lib/features/contacts/contact-labels';

	/** The catalog's options as checkboxes by group, e.g. to filter contacts or to pick a campaign's audience. */
	let {
		catalog,
		value = $bindable([]),
		count,
		singleChoice = false,
		disabled = false,
	}: {
		catalog: LabelCatalog;
		value: LabelId[];
		/** How many contacts an option reaches, shown after its name. */
		count?: (id: LabelId) => number;
		/** When true, picking an option in a single-choice group replaces any other option in that group. */
		singleChoice?: boolean;
		disabled?: boolean;
	} = $props();
	const groups = $derived(
		catalog.groups
			.filter((group) => !group.archived)
			.map((group) => ({ ...group, options: group.options.filter((option) => !option.archived) }))
			.filter((group) => group.options.length > 0),
	);

	function flip(group: (typeof groups)[number], id: LabelId) {
		if (singleChoice && !group.multiple) {
			value = chooseLabel(value, group, value.includes(id) ? null : id);
			return;
		}
		value = value.includes(id) ? value.filter((candidate) => candidate !== id) : [...value, id];
	}
</script>

<div class="space-y-3">
	{#each groups as group (group.id)}
		<fieldset class="space-y-1" {disabled}>
			<legend class="text-muted-foreground mb-1 text-xs font-medium">{group.name}</legend>
			{#each group.options as option (option.id)}
				<label
					class="hover:bg-accent flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-1.5 text-sm max-md:min-h-11 md:pointer-coarse:min-h-10"
				>
					<Checkbox
						class="touch-check"
						checked={value.includes(option.id)}
						onCheckedChange={() => flip(group, option.id)}
						{disabled}
					/>
					<span class="flex-1">{option.name}</span>
					{#if count}<span class="text-muted-foreground text-xs tabular-nums">{count(option.id)}</span>{/if}
				</label>
			{/each}
		</fieldset>
	{/each}
</div>
