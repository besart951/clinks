<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialIndex, EditorialDetails, EditorialKind } from '@clinks/contracts/media-editorial';
	let {
		index,
		draft,
		kind,
		blocked,
	}: { index: EditorialIndex; draft: EditorialDetails; kind: EditorialKind; blocked: boolean } = $props();
	const w = useWorkspace();
	let audience = $state<'guest' | 'package' | 'assigned'>('guest');
	const can = (d: Pick<EditorialDetails,'publicListing'|'freePlayback'|'personalEligible'|'packageEligible'>,current=true) =>
		(index.publicCatalog&&d.publicListing&&current&&d.freePlayback) || (audience === 'package' && d.packageEligible) || (audience === 'assigned' && d.personalEligible);
	const current = $derived(!blocked && can(draft));
</script>

<details class="min-w-0 rounded-lg border p-3">
	<summary class="cursor-pointer font-medium">{w.t('ui.ws.editorial.preview')}</summary>
	<label class="my-2 grid gap-1 text-sm">
		{w.t('ui.ws.editorial.audience_preview')}<select
			class="min-w-0 rounded-md border bg-background p-2"
			bind:value={audience}
		>
			{#each ['guest', 'package', 'assigned'] as role}<option value={role}>
					{w.t('ui.ws.editorial.' + role)}
				</option>{/each}
		</select>
	</label>
	<p>{w.t(current ? 'ui.ws.editorial.permitted' : 'ui.ws.editorial.restricted')}</p>
	{#if kind === 'playlist'}<ol class="list-inside list-decimal">
			{#each draft.entries as entry, i (i)}
				{@const video = index.published.find((v) => v.kind === 'video' && v.id === entry.mediaVersionId)}
				{@const usable =
					video &&
					!index.records.some((r) => r.kind === 'video' && r.id === video.ownerId && r.blocked) &&
					can(video.draft,index.records.some(r=>r.currentVersionId===video.id))}
				<li class="break-words">
					{video?.draft.title ?? w.t('ui.ws.editorial.unavailable')} · {w.t(
						current && usable ? 'ui.ws.editorial.permitted' : 'ui.ws.editorial.restricted',
					)}
				</li>{/each}
		</ol>{/if}
</details>
