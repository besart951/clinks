<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { ContactRole } from '@clinks/domain/contact-roles';
	import type { LabelId } from '@clinks/domain/ids';
	import { Label } from '@clinks/ui/components/ui/label';
	import Choice from '#lib/components/common/Choice.svelte';
	import { chooseLabel, groupsFor, labelColorClasses, type LabelCatalog } from '#lib/features/contacts/contact-labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	/**
	 * A contact's labels, picked from the catalog: a choice per single-choice group, chips to switch per
	 * multiple-choice group. Only groups for the contact's roles; nothing is typed. `rows` lays them out like the
	 * attribute list on the contact page; otherwise they stack as form fields.
	 */
	let {
		catalog,
		labels,
		roles,
		rows = false,
		onchange,
	}: {
		catalog: LabelCatalog;
		labels: readonly LabelId[];
		roles: readonly ContactRole[];
		rows?: boolean;
		onchange: (labels: LabelId[]) => void;
	} = $props();
	const workspace = useWorkspace();
	const groups = $derived(
		groupsFor(catalog, roles)
			.map((group) => ({
				...group,
				options: group.options.filter((option) => !option.archived || labels.includes(option.id)),
			}))
			.filter((group) => group.options.length > 0),
	);
	const line = $derived(
		rows ? 'grid gap-1.5 px-1 sm:grid-cols-[minmax(7rem,9rem)_minmax(0,1fr)] sm:items-center sm:gap-3' : 'grid gap-1.5',
	);
	const caption = $derived(rows ? 'text-muted-foreground text-[13px] font-normal' : 'text-sm font-medium');
</script>

{#if groups.length > 0}
	<div class={rows ? 'space-y-1.5' : 'space-y-3'}>
		{#each groups as group (group.id)}
			{#if group.multiple}
				<div class={line} role="group" aria-labelledby="label-group-{group.id}">
					<span id="label-group-{group.id}" class={caption}>{group.name}</span>
					<div class="flex flex-wrap gap-1.5">
						{#each group.options as option (option.id)}
							{@const on = labels.includes(option.id)}
							<button
								type="button"
								class="inline-flex min-h-7 items-center gap-1 rounded-full border px-2.5 text-xs pointer-coarse:min-h-10 {on
									? labelColorClasses[option.color]
									: 'text-muted-foreground hover:bg-accent'}"
								aria-pressed={on}
								onclick={() => onchange(chooseLabel(labels, group, option.id))}
							>
								{#if on}<Check class="size-3" aria-hidden="true" />{/if}{option.name}
							</button>
						{/each}
					</div>
				</div>
			{:else}
				<div class={line}>
					<Label for="label-{group.id}" class={caption}>{group.name}</Label>
					<Choice
						id="label-{group.id}"
						label={group.name}
						class={rows ? 'h-8 w-full sm:max-w-72' : 'w-full'}
						value={group.options.find((option) => labels.includes(option.id))?.id ?? ''}
						searchable={group.options.length > 8}
						options={[
							{ value: '', label: workspace.t('ui.ws.labels.none') },
							...group.options.map((option) => ({ value: option.id, label: option.name })),
						]}
						onchange={(value) => onchange(chooseLabel(labels, group, (value || null) as LabelId | null))}
					/>
				</div>
			{/if}
		{/each}
	</div>
{/if}
