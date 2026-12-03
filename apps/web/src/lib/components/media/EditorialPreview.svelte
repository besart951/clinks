<script lang="ts">
	import Choice from '#lib/components/common/Choice.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialIndex, EditorialDetails, EditorialKind } from '@clinks/contracts/media-editorial';
	let {
		index,
		draft,
		kind,
		blocked,
	}: { index: EditorialIndex; draft: EditorialDetails; kind: EditorialKind; blocked: boolean } = $props();
	const workspace = useWorkspace();
	const audiences = ['guest', 'package', 'assigned'] as const;
	let audience = $state<(typeof audiences)[number]>('guest');
	type Flags = Pick<EditorialDetails, 'publicListing' | 'freePlayback' | 'personalEligible' | 'packageEligible'>;
	const free = (d: Flags) => d.publicListing && d.freePlayback;
	const eligible = (d: Flags) =>
		audience === 'package' ? d.packageEligible : audience === 'assigned' && d.personalEligible;
	function can(clip?: Flags, isCurrent = true) {
		return (
			!blocked &&
			((index.publicCatalog && free(draft) && (!clip || (isCurrent && free(clip)))) ||
				(eligible(draft) && (!clip || eligible(clip))))
		);
	}
	const current = $derived(can());
</script>

<details class="min-w-0 rounded-lg border p-3">
	<summary class="cursor-pointer font-medium">{workspace.t('ui.ws.editorial.preview')}</summary>
	<label class="my-2 grid gap-1 text-sm">
		{workspace.t('ui.ws.editorial.audience_preview')}<Choice
			label={workspace.t('ui.ws.editorial.audience_preview')}
			value={audience}
			onchange={(value) => (audience = audiences.find((role) => role === value) ?? 'guest')}
			options={audiences.map((role) => ({ value: role, label: workspace.t('ui.ws.editorial.' + role) }))}
		/>
	</label>
	<p>{workspace.t(current ? 'ui.ws.editorial.permitted' : 'ui.ws.editorial.restricted')}</p>
	{#if kind === 'playlist'}<ol class="list-inside list-decimal">
			{#each draft.entries as entry, i (i)}
				{@const video = index.published.find((v) => v.kind === 'video' && v.id === entry.mediaVersionId)}
				{@const usable =
					video &&
					!index.records.some((r) => r.kind === 'video' && r.id === video.ownerId && r.blocked) &&
					can(
						video.draft,
						index.records.some((r) => r.currentVersionId === video.id),
					)}
				<li class="break-words">
					{video?.draft.title ?? workspace.t('ui.ws.editorial.unavailable')} · {workspace.t(
						current && usable ? 'ui.ws.editorial.permitted' : 'ui.ws.editorial.restricted',
					)}
				</li>{/each}
		</ol>{/if}
</details>
