<script lang="ts">
	import ContentLanguage from './ContentLanguage.svelte';
	import ClipQueue from './ClipQueue.svelte';
	import CirclePlay from '@lucide/svelte/icons/circle-play';
	import Play from '@lucide/svelte/icons/play';

	import { onMount } from 'svelte';
	import type { PlanView } from '@clinks/contracts/media-assignments';
	import type { ViewerSummary } from '@clinks/contracts/media-viewer';
	import type { MediaViewerRepository } from '#lib/data/media/viewer-repository';
	import { mediaNotice } from '#lib/features/media/public-language';
	import type { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import { useMediaLanguage } from '#lib/features/media/public-language';
	const language = useMediaLanguage();
	import { Button } from '@clinks/ui/components/ui/button';
	import MediaPlayer from './MediaPlayer.svelte';
	let { viewer, repo, lang }: { viewer: ViewerSummary; repo: MediaViewerRepository; lang: PublicBookingLocale } =
		$props();
	const t = (key: string, params: Record<string, number | string> = {}) => lang.t(key, params);
	let plans = $state<PlanView[]>([]),
		ready = $state(false),
		failure = $state.raw<unknown>(null),
		progressError = $state(false),
		selected = $state<{ snapshot: PlanView; id: string; index: number; seconds: number } | null>(null);
	let seq = 0,
		pending = Promise.resolve();
	async function refresh() {
		const req = ++seq;
		try {
			const rows = await repo.plans();
			if (req !== seq) return;
			plans = rows;
			failure = null;
			ready = true;
		} catch (e) {
			if (req !== seq) return;
			plans = [];
			selected = null;
			failure = e;
		}
	}
	onMount(() => {
		void refresh();
		const clock = setInterval(refresh, 60000);
		return () => {
			clearInterval(clock);
			seq++;
		};
	});
	async function play(p: PlanView, index: number, seconds = 0, resume = false) {
		try {
			const snapshot = viewer.scope === 'physio' && repo.start ? await repo.start(p, resume) : p;
			selected = {
				snapshot,
				id: p.id,
				index: resume ? (snapshot.position?.index ?? index) : index,
				seconds: resume ? (snapshot.position?.seconds ?? seconds) : seconds,
			};
		} catch (e) {
			failure = e;
			return;
		}
		progressError = false;
	}

	function report(plan: PlanView, versionId: string, seconds: number, i?: number) {
		const index =
			i !== undefined && plan.clips[i]?.versionId === versionId
				? i
				: plan.clips.findIndex((c) => c.versionId === versionId);
		if (index < 0) return;
		const save = () => repo.position(plan.id, { index, seconds, trainingId: plan.trainingId });
		pending = pending.then(save, save).catch(() => {
			progressError = true;
		});
	}
</script>

<svelte:window onfocus={() => void refresh()} />
{#if failure !== null}<p role="alert">{mediaNotice(failure, t)}</p>
	<Button variant="outline" onclick={refresh}>{t('ui.ws.media_plan.refresh')}</Button>
{:else if ready}
	{#if plans.some((p) => [...p.targets, ...p.clips].some((c) => c.translations))}<ContentLanguage />{/if}
	{#each plans as next (next.id)}
		{@const original = selected?.id === next.id ? selected.snapshot : next}
		{@const p = {
			...original,
			clips: original.clips.map((c) => language.localize(c)),
			targets: original.targets.map((t) => language.localize(t)),
		}}
		{@const title = p.targets.map((t) => t.title).join(' · ')}
		{@const resume = p.resumeClip ? language.localize(p.resumeClip) : (p.clips[p.position?.index ?? 0] ?? p.clips[0])}
		<article class="grid min-w-0 grid-cols-1 gap-3 rounded-(--detail-radius) border bg-card p-3 sm:p-4">
			<h2 class="flex min-w-0 items-start gap-2 border-b pb-3 text-base font-semibold wrap-anywhere">
				<CirclePlay class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<span>{title}</span>
			</h2>
			<p class="text-muted-foreground text-sm">
				{t(
					p.access === 'subscription'
						? 'ui.ws.physio_studio.subscription'
						: viewer.scope === 'physio'
							? 'ui.ws.media_plan.from_physio'
							: 'ui.ws.media_plan.from_spitex',
				)} · {lang.day(p.startsOn)} – {lang.day(p.through)}
			</p>
			{#if p.instruction}<p class="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{p.instruction}</p>{/if}
			{#if resume && selected?.id !== p.id}
				{@const cover = p.position ? resume.cover : (p.targets[0]?.cover ?? resume.cover)}
				<div
					class="grid min-w-0 grid-cols-1 items-start gap-3 {!next.resumeOnly && p.clips.length > 1
						? 'md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
						: ''}"
				>
					<button
						type="button"
						class="grid min-w-0 overflow-hidden rounded-xl border text-start hover:border-primary"
						onclick={() => play(p, p.position?.index ?? 0, p.position?.seconds ?? 0, true)}
					>
						{#if cover}<img src={cover} alt="" class="aspect-video w-full object-cover" />{/if}
						<span class="flex items-center gap-2 p-3 text-sm font-semibold wrap-anywhere">
							<Play class="size-4 shrink-0 text-primary" aria-hidden="true" />{p.position
								? t('ui.ws.media_plan.continue', { title: resume.title })
								: t('ui.ws.media_plan.start')}
						</span>
					</button>
					{#if !next.resumeOnly && p.clips.length > 1}<ClipQueue
							clips={p.clips}
							current={p.position?.index ?? 0}
							select={(i) => play(p, i)}
						/>{/if}
				</div>{/if}
			{#if !next.resumeOnly && viewer.scope === 'physio' && (p.position || selected?.id === p.id)}
				<Button variant="outline" onclick={() => play(next, 0)}>{t('ui.ws.physio_studio.restart')}</Button>
			{/if}
			{#if selected?.id === p.id}
				{@const start = p.clips[selected.index]}
				{#if start}
					{#key (p.trainingId ?? p.id) + ':' + selected.index}<MediaPlayer
							playlist={{
								context: { tenantId: viewer.tenantId, scope: viewer.scope, trainingId: p.trainingId },
								clips: p.clips,
								canPreviewDemo: async (id) =>
									(await repo.plans()).some((plan) => plan.id === p.id && plan.clips.some((c) => c.versionId === id)),
							}}
							showTitle={p.clips.some((clip) => clip.title !== title)}
							{t}
							progression={{
								startAt: { versionId: start.versionId, seconds: selected.seconds, index: selected.index },
								onProgress: (pos) => report(p, pos.versionId, pos.seconds, pos.index),
							}}
						/>
					{/key}{/if}{/if}
		</article>
	{:else}<p class="text-muted-foreground text-sm">{t('ui.ws.media_plan.empty')}</p>{/each}
	{#if progressError}<p role="status">{t('ui.ws.media_plan.position_failed')}</p>{/if}{/if}
