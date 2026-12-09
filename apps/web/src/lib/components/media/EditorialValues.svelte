<!--
	A video or playlist for someone who may publish but not edit it: its texts, categories, order and access as text
	instead of a locked form, so what will be published is easy to read. Captions stay folded away.
-->
<script lang="ts">
	import ValueList from '#lib/components/common/ValueList.svelte';
	import { mediaProfiles, type MediaScope } from '@clinks/domain/media';
	import type { EditorialDetails, EditorialIndex, EditorialKind } from '@clinks/contracts/media-editorial';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		scope,
		kind,
		draft,
		index,
	}: { scope: MediaScope; kind: EditorialKind; draft: EditorialDetails; index: EditorialIndex } = $props();
	const workspace = useWorkspace();
	const fieldLabel = (name: string) => 'ui.ws.editorial.' + name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
	const flags = ['publicListing', 'freePlayback', 'personalEligible', 'packageEligible'] as const;
	const titleOf = (versionId: string | null) =>
		index.published.find((version) => version.id === versionId)?.draft.title;
	const access = $derived(flags.filter((flag) => draft[flag]).map((flag) => workspace.t(fieldLabel(flag))));
</script>

{#snippet captions()}
	<details>
		<summary class="cursor-pointer">{workspace.t('ui.ws.editorial.show_captions')}</summary>
		<pre
			class="bg-muted/40 mt-2 max-h-60 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">{draft.captions}</pre>
	</details>
{/snippet}

{#snippet entries()}
	<ol class="grid list-inside list-decimal gap-1">
		{#each draft.entries as entry, position (position)}
			<li>
				{workspace.t('ui.ws.editorial.entry_line', {
					title: titleOf(entry.mediaVersionId) ?? workspace.t('ui.ws.editorial.unavailable'),
					repetitions: entry.repetitions,
					pause: entry.pauseSeconds,
				})}
			</li>
		{/each}
	</ol>
{/snippet}

<ValueList
	columns={2}
	items={[
		{ label: workspace.t('ui.ws.editorial.title'), value: draft.title, long: true },
		{ label: workspace.t('ui.ws.editorial.language'), value: draft.language },
		...mediaProfiles[scope].fields.map((field) => ({
			label: workspace.t(fieldLabel(field)),
			value: draft.fields[field],
		})),
		{ label: workspace.t('ui.ws.editorial.instructions'), value: draft.instructions, long: true },
		{
			label: workspace.t('ui.ws.editorial.captions'),
			content: kind === 'video' && draft.captions ? captions : undefined,
			long: true,
		},
		{
			label: workspace.t('ui.ws.media.categories'),
			value: draft.categories
				.map((id) => index.categories.find((category) => category.id === id)?.name)
				.filter(Boolean)
				.join(', '),
			long: true,
		},
		{
			label: workspace.t('ui.ws.editorial.entries'),
			content: kind === 'playlist' && draft.entries.length > 0 ? entries : undefined,
			long: true,
		},
		{
			label: workspace.t('ui.ws.editorial.access'),
			value: access.length > 0 ? access.join(', ') : workspace.t('ui.ws.editorial.no_access'),
			long: true,
		},
		{ label: workspace.t('ui.ws.editorial.trailer_label'), value: titleOf(draft.trailerVersionId), long: true },
	]}
/>
