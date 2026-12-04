<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { EditorialIndex, EditorialDetails, EditorialKind } from '@clinks/contracts/media-editorial';
	let {
		index,
		draft,
		kind,
		blocked,
	}: { index: EditorialIndex; draft: EditorialDetails; kind: EditorialKind; blocked: boolean } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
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
	const verdict = (ok: boolean) => workspace.t(ok ? 'ui.ws.editorial.permitted' : 'ui.ws.editorial.restricted');
	const dot = (ok: boolean) => (ok ? 'bg-emerald-600' : 'bg-muted-foreground/50');
</script>

<!-- A closed <details> keeps its text findable with «Find in page». -->
<details class="group min-w-0 rounded-xl border">
	<summary
		class="hover:bg-muted/40 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium [&::-webkit-details-marker]:hidden"
	>
		{workspace.t('ui.ws.editorial.preview')}
		<ChevronDown
			class="text-muted-foreground ms-auto size-4 transition-transform group-open:rotate-180"
			aria-hidden="true"
		/>
	</summary>
	<div class="grid min-w-0 gap-3 border-t px-3 py-3">
		<ToggleChoice
			choice={{
				id: uid + '-audience',
				label: workspace.t('ui.ws.editorial.audience_preview'),
				look: 'segmented',
				options: audiences.map((role) => ({ value: role, label: workspace.t('ui.ws.editorial.' + role) })),
			}}
			value={audience}
			onchange={(value) => (audience = audiences.find((role) => role === value) ?? 'guest')}
		/>
		<p class="flex items-center gap-2 text-sm">
			<span class="size-2 shrink-0 rounded-full {dot(current)}" aria-hidden="true"></span>{verdict(current)}
		</p>
		{#if kind === 'playlist' && draft.entries.length}<ol class="grid min-w-0 gap-1.5 text-sm">
				{#each draft.entries as entry, i (i)}
					{@const video = index.published.find((v) => v.kind === 'video' && v.id === entry.mediaVersionId)}
					{@const usable =
						!!video &&
						!index.records.some((r) => r.kind === 'video' && r.id === video.ownerId && r.blocked) &&
						can(
							video.draft,
							index.records.some((r) => r.currentVersionId === video.id),
						)}
					<li class="flex min-w-0 items-center gap-2">
						<span class="text-muted-foreground w-4 shrink-0 text-xs tabular-nums">{i + 1}</span>
						<span class="min-w-0 flex-1 truncate">
							{video?.draft.title ?? workspace.t('ui.ws.editorial.unavailable')}
						</span>
						<span class="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs">
							<span class="size-1.5 rounded-full {dot(current && usable)}" aria-hidden="true"></span>
							{verdict(current && usable)}
						</span>
					</li>{/each}
			</ol>{/if}
	</div>
</details>
