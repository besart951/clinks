<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Globe from '@lucide/svelte/icons/globe';
	import Layers from '@lucide/svelte/icons/layers';
	import UserCheck from '@lucide/svelte/icons/user-check';
	import type { Component } from 'svelte';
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
	type Rule = { icon: Component<{ class?: string; 'aria-hidden'?: 'true' }>; tone: string; key: string };
	/** The ways in, as the draft's switches stand: one line each, in the order of the switches. */
	const rules = $derived.by(() => {
		const list: Rule[] = [];
		if (!draft.publicListing) list.push({ icon: EyeOff, tone: 'text-muted-foreground', key: 'rule_hidden' });
		else if (draft.freePlayback)
			list.push({ icon: Globe, tone: 'text-emerald-600 dark:text-emerald-400', key: 'rule_free' });
		else
			list.push({
				icon: Eye,
				tone: 'text-amber-600 dark:text-amber-400',
				key: draft.trailerVersionId ? 'rule_trailer' : 'rule_listed',
			});
		if (draft.personalEligible) list.push({ icon: UserCheck, tone: 'text-foreground', key: 'rule_personal' });
		if (draft.packageEligible) list.push({ icon: Layers, tone: 'text-foreground', key: 'rule_package' });
		return list;
	});
	const routes = $derived(Number(draft.publicListing) + Number(draft.personalEligible) + Number(draft.packageEligible));
	const dot = (ok: boolean) => (ok ? 'bg-emerald-600' : 'bg-muted-foreground/50');
</script>

<!-- A closed <!-- A closed <details> keeps its text findable with «Find in page». -->
<details class="group bg-muted/20 min-w-0 rounded-xl border">
	<summary
		class="hover:bg-muted/40 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium [&::-webkit-details-marker]:hidden"
	>
		<ChevronRight class="text-muted-foreground size-4 transition-transform group-open:rotate-90" aria-hidden="true" />
		{workspace.t('ui.ws.editorial.preview')}
		<span class="text-muted-foreground ms-auto text-xs font-normal">
			{routes === 0
				? workspace.t('ui.ws.editorial.routes_none')
				: routes === 1
					? workspace.t('ui.ws.editorial.routes_one')
					: workspace.t('ui.ws.editorial.routes_many', { count: routes })}
		</span>
	</summary>
	<div class="grid min-w-0 gap-4 border-t px-3 py-3">
		<ul class="grid min-w-0 gap-2.5">
			{#each rules as rule (rule.key)}
				<li class="flex min-w-0 items-start gap-2.5">
					<rule.icon class="mt-0.5 size-3.5 shrink-0 {rule.tone}" aria-hidden="true" />
					<span class="grid min-w-0">
						<span class="text-xs font-medium">{workspace.t('ui.ws.editorial.' + rule.key)}</span>
						<span class="text-muted-foreground text-xs">{workspace.t('ui.ws.editorial.' + rule.key + '_hint')}</span>
					</span>
				</li>{/each}
		</ul>
		<div class="grid min-w-0 gap-3 border-t pt-3">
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
	</div>
</details>
