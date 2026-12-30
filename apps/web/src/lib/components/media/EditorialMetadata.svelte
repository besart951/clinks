<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Chip from '#lib/components/common/Chip.svelte';
	import PropertyChips from '#lib/components/common/PropertyChips.svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import { mediaProfiles } from '@clinks/domain/media';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialDetails, EditorialIndex } from '@clinks/contracts/media-editorial';
	import type { EditorialCopy } from '#lib/features/media/editorial-copy.svelte';
	import type { EditorialEntry } from '#lib/features/media/editorial-entry';
	import RegionPicker from './RegionPicker.svelte';
	let {
		draft = $bindable(),
		entry,
		copy,
		index,
	}: { draft: EditorialDetails; entry: EditorialEntry; copy: EditorialCopy; index: EditorialIndex } = $props();
	const { scope, kind } = $derived(entry);
	const workspace = useWorkspace();
	function update(key: string, value: string | undefined) {
		const fields = { ...copy.text.fields, [key]: value };
		if (!value) delete fields[key as keyof typeof fields];
		copy.update({ fields });
		entry.changed?.();
	}
	const fieldLabel = (name: string) => 'ui.ws.editorial.' + name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
	const uid = $props.id();

	const properties = $derived(
		mediaProfiles[scope].fields
			.filter((f) => f !== 'bodyRegion')
			.map((field) => ({
				key: field,
				label: workspace.t(fieldLabel(field)),
				value: copy.text.fields[field],
			})),
	);
</script>

<label for="{uid}-instructions" class="sr-only">
	{workspace.t('ui.ws.editorial.instructions')}
</label>
<!-- field-sizing: the text box grows with the instructions instead of scrolling in a fixed frame. -->
<Textarea
	id="{uid}-instructions"
	value={copy.text.instructions}
	oninput={(e) => {
		copy.update({ instructions: e.currentTarget.value });
		entry.changed?.();
	}}
	maxlength={5000}
	placeholder={workspace.t('ui.ws.editorial.instructions_placeholder')}
	class="hover:border-input text-muted-foreground focus-visible:text-foreground max-h-[16lh] min-h-[2lh] w-full resize-none border-transparent bg-transparent px-1.5 py-1 leading-relaxed shadow-none dark:bg-transparent"
/>

<div class="grid min-w-0 gap-3 border-t pt-3">
	{#if scope === 'physio'}<RegionPicker
			value={copy.text.fields.bodyRegion}
			suggestions={index.regions ?? []}
			onchange={(v) => update('bodyRegion', v)}
		/>{/if}
	<PropertyChips items={properties} onchange={update} />
	{#if index.categories.length}<div class="grid min-w-0">
			<div class="flex min-w-0 flex-wrap items-center gap-1.5">
				{#each draft.categories as cid (cid)}
					{@const name = index.categories.find((c) => c.id === cid)?.name ?? ''}
					<Chip
						remove={{
							label: workspace.t('ui.ws.editorial.chip_remove', { label: name }),
							run: () => {
								draft.categories = draft.categories.filter((i) => i !== cid);
								entry.changed?.();
							},
						}}
					>
						{name}
					</Chip>
				{/each}
				<SearchPicker
					value=""
					field={{
						size: 'sm',
						class: 'w-auto max-w-full rounded-full border-dashed',
						label: workspace.t('ui.ws.media.categories'),
						placeholder: workspace.t('ui.ws.editorial.add_category'),
					}}
					source={{
						options: index.categories
							.filter((c) => !c.archived && !draft.categories.includes(c.id))
							.map((c) => ({ value: c.id, label: c.name })),
					}}
					onchange={(cid) => {
						draft.categories = [...draft.categories, cid];
						entry.changed?.();
					}}
				/>
			</div>
		</div>{/if}
	{#if kind === 'video'}<details class="group min-w-0">
			<summary
				class="text-muted-foreground hover:text-foreground flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium [&::-webkit-details-marker]:hidden"
			>
				<ChevronRight aria-hidden="true" class="size-4 shrink-0 group-open:rotate-90" />
				{workspace.t('ui.ws.editorial.captions')}
			</summary>
			<label for="{uid}-captions" class="sr-only">{workspace.t('ui.ws.editorial.captions')}</label>
			<Textarea
				id="{uid}-captions"
				class="mt-2 max-h-[14lh] font-mono text-xs"
				bind:value={draft.captions}
				maxlength={125000}
				placeholder="WEBVTT"
			/>
		</details>{/if}
</div>
