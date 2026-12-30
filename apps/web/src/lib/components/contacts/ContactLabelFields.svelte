<script lang="ts">
	import * as Popover from '@clinks/ui/components/ui/popover';
	import { Button } from '@clinks/ui/components/ui/button';
	import Plus from '@lucide/svelte/icons/plus';
	import LabelChip from './LabelChip.svelte';
	import Check from '@lucide/svelte/icons/check';
	import type { PartyRole } from '@clinks/domain/party-roles';
	import type { LabelId } from '@clinks/domain/ids';
	import { Label } from '@clinks/ui/components/ui/label';
	import Choice from '#lib/components/common/Choice.svelte';
	import { chooseLabel, groupsFor, labelColorClasses, type LabelCatalog } from '#lib/features/contacts/contact-labels';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { SectionReveal } from '#lib/features/contacts/contact-sections.svelte';
	import { untrack } from 'svelte';

	/**
	 * A contact's labels, picked from the catalog: a choice per single-choice group, chips to switch per
	 * multiple-choice group. Only groups for the contact's roles; nothing is typed. `rows` lays them out like the
	 * attribute list on the contact page; otherwise they stack as form fields.
	 */
	let {
		catalog,
		assignment,
		layout,
		onchange,
	}: {
		catalog: LabelCatalog;
		assignment: { roles: readonly PartyRole[]; labels: readonly LabelId[] };
		/** On a record card the section can open directly on its label picker. */
		layout?: { rows: true; reveal?: SectionReveal };
		onchange: (labels: LabelId[]) => void;
	} = $props();
	const { roles, labels } = $derived(assignment);
	const rows = $derived(layout?.rows === true);
	const workspace = useWorkspace();
	const uid = $props.id();
	let pending = untrack(() => layout?.reveal);
	let open = $state(!!pending?.start);

	/** The labels saved last; the contact's own arrive only once the save is through. */
	let picked: readonly LabelId[] | null = null;

	function change(next: LabelId[]) {
		picked = next;
		onchange(next);
	}

	function openChange(next: boolean) {
		if (next || !pending) return;
		pending.done((picked ?? labels).length > 0);
		pending = undefined;
	}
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

{#snippet choices()}
	<div class={rows ? 'space-y-1.5' : 'space-y-3'}>
		{#each groups as group (group.id)}
			{#if group.multiple}
				<div class={line} role="group" aria-labelledby="{uid}-label-group-{group.id}">
					<span id="{uid}-label-group-{group.id}" class={caption}>{group.name}</span>
					<div class="flex flex-wrap gap-1.5">
						{#each group.options as option (option.id)}
							{@const on = labels.includes(option.id)}
							<button
								type="button"
								class="touch-target inline-flex max-md:max-w-full max-md:wrap-anywhere min-h-7 items-center gap-1 rounded-full border px-2.5 text-xs pointer-coarse:min-h-10 {on
									? labelColorClasses[option.color]
									: 'text-muted-foreground hover:bg-accent'}"
								aria-pressed={on}
								onclick={() => change(chooseLabel(labels, group, option.id))}
							>
								{#if on}<Check class="size-3" aria-hidden="true" />{/if}{option.name}
							</button>
						{/each}
					</div>
				</div>
			{:else}
				<div class={line}>
					<Label for="{uid}-label-{group.id}" class={caption}>{group.name}</Label>
					<Choice
						field={{
							id: `${uid}-label-${group.id}`,
							label: group.name,
							class: rows ? 'h-8 w-full sm:max-w-72' : 'w-full',
							searchable: group.options.length > 8,
						}}
						value={group.options.find((option) => labels.includes(option.id))?.id ?? ''}
						options={[
							{ value: '', label: workspace.t('ui.ws.labels.none') },
							...group.options.map((option) => ({ value: option.id, label: option.name })),
						]}
						onchange={(value) => change(chooseLabel(labels, group, (value || null) as LabelId | null))}
					/>
				</div>
			{/if}
		{/each}
	</div>
{/snippet}

{#if groups.length > 0}
	{#if rows}
		<div class="space-y-2 px-1">
			{#each groups as group (group.id)}
				{@const selected = group.options.filter((option) => labels.includes(option.id))}
				{#if selected.length}
					<div class={line}>
						<span class={caption}>{group.name}</span>
						<div class="flex min-w-0 flex-wrap gap-1.5">
							{#each selected as label (label.id)}<LabelChip {label} group={group.name} />{/each}
						</div>
					</div>
				{/if}
			{/each}
			<Popover.Root bind:open onOpenChange={openChange}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button {...props} type="button" class="touch-target text-muted-foreground" variant="ghost" size="sm">
							<Plus class="size-4" />{workspace.t('ui.ws.labels.add_to_contact')}
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content
					align="start"
					class="max-h-[min(65dvh,var(--bits-popover-content-available-height))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-3"
					aria-label={workspace.t('ui.ws.labels.title')}
				>
					{@render choices()}
				</Popover.Content>
			</Popover.Root>
		</div>
	{:else}
		{@render choices()}
	{/if}
{/if}
