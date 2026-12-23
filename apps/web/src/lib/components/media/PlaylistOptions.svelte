<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialIndex } from '@clinks/contracts/media-editorial';
	import type { PlaylistDraft } from '#lib/features/media/playlist-draft.svelte';
	import EditorialMetadata from './EditorialMetadata.svelte';
	import EditorialAccess from './EditorialAccess.svelte';
	import EditorialBlock from './EditorialBlock.svelte';
	import PlanUpdates from './PlanUpdates.svelte';
	import StudioAssignment from './StudioAssignment.svelte';
	import OfferManager from './OfferManager.svelte';
	let { model, index, refresh }: { model: PlaylistDraft; index: EditorialIndex; refresh: () => Promise<void> } =
		$props();
	const workspace = useWorkspace();
	const live = $derived(index.published.find((v) => v.id === model.record?.currentVersionId && !model.record?.blocked));
	const entry = $derived({
		id: model.id,
		kind: 'playlist' as const,
		scope: 'physio' as const,
		initial: model.draft,
		record: model.record,
		changed: () => model.changed(),
	});
	let panel = $state<'assign' | 'offer' | 'updates'>();
</script>

<details class="text-sm space-y-3">
	<summary class="cursor-pointer py-2 font-medium">{workspace.t('ui.ws.physio_studio.options')}</summary>
	<EditorialMetadata {entry} {index} copy={model.copy} bind:draft={model.draft} />
	<EditorialAccess
		bind:draft={model.draft}
		changed={() => model.changed()}
		trailers={index.published
			.filter(
				(v) =>
					v.kind === 'video' &&
					v.draft.freePlayback &&
					v.draft.publicListing &&
					index.records.some((r) => r.currentVersionId === v.id && !r.blocked),
			)
			.map((v) => ({ value: v.id, label: v.draft.title, detail: v.draft.language }))}
	/>
	{#if model.record && workspace.session.can('physio.media.publish')}
		<EditorialBlock
			{entry}
			disabled={model.dirty || model.publishing}
			done={async (record) => {
				model.record = record;
				await refresh();
			}}
		/>
	{/if}
</details>
{#if live}
	<div class="flex flex-wrap gap-2">
		{#if live.draft.personalEligible && workspace.session.can('physio.read') && workspace.session.can('physio.media.assign')}
			<Button variant="outline" size="sm" onclick={() => (panel = panel === 'assign' ? undefined : 'assign')}>
				{workspace.t('ui.ws.studio.assign')}
			</Button>
			<Button
				variant="ghost"
				size="sm"
				class="min-h-9 h-auto whitespace-normal"
				onclick={() => (panel = panel === 'updates' ? undefined : 'updates')}
			>
				{workspace.t('ui.ws.physio_studio.updates')}
			</Button>
		{/if}
		{#if live.draft.packageEligible && workspace.session.can('physio.media.sell')}
			<Button variant="outline" size="sm" onclick={() => (panel = panel === 'offer' ? undefined : 'offer')}>
				{workspace.t('ui.ws.studio.offer')}
			</Button>
		{/if}
	</div>
	{#if panel === 'updates'}{#key live.id}<PlanUpdates
				playlistId={model.id}
				version={live.id}
				title={live.draft.title}
			/>{/key}{:else if panel === 'assign'}<StudioAssignment
			version={live.id}
		/>{:else if panel === 'offer'}<OfferManager scope="physio" version={live.id} />{/if}
{/if}
