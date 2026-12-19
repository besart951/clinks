<script lang="ts">
	import CirclePlay from '@lucide/svelte/icons/circle-play';
	import Play from '@lucide/svelte/icons/play';

	import { onMount } from 'svelte';
	import type { PlanView } from '@clinks/contracts/media-assignments';
	import type { ViewerSummary } from '@clinks/contracts/media-viewer';
	import type { MediaViewerRepository } from '#lib/data/media-viewer';
	import { mediaNotice } from '#lib/features/media/public-language';
	import type { PublicBookingLocale } from '#lib/features/booking/public-locale.svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import MediaPlayer from './MediaPlayer.svelte';
	let { viewer, repo, lang }: { viewer: ViewerSummary; repo: MediaViewerRepository; lang: PublicBookingLocale } =
		$props();
	const t = (key: string, params: Record<string, number | string> = {}) => lang.t(key, params);
	let plans = $state<PlanView[]>([]),
		ready = $state(false),
		failure = $state.raw<unknown>(null),
		progressError = $state(false),
		selected = $state<{ id: string; index: number; seconds: number } | null>(null);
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
	function play(p: PlanView, index: number, seconds = 0) {
		selected = { id: p.id, index, seconds };
		progressError = false;
	}
	const group = (c: PlanView['clips'][number]) => c.playlistVersionId ?? c.versionId;
	function report(plan: PlanView, versionId: string, seconds: number, i?: number) {
		const index =
			i !== undefined && plan.clips[i]?.versionId === versionId
				? i
				: plan.clips.findIndex((c) => c.versionId === versionId);
		if (index < 0) return;
		const save = () => repo.position(plan.id, { index, seconds });
		pending = pending.then(save, save).catch(() => {
			progressError = true;
		});
	}
</script>

<svelte:window onfocus={() => void refresh()} />
{#if failure !== null}<p role="alert">{mediaNotice(failure, t)}</p>
	<Button variant="outline" onclick={refresh}>{t('ui.ws.media_plan.refresh')}</Button>
{:else if ready}
	{#each plans as p (p.id)}
		{@const title = p.targets.map((t) => t.title).join(' · ')}
		{@const resume = p.clips[p.position?.index ?? 0]}
		<article class="grid min-w-0 grid-cols-1 gap-3 rounded-(--detail-radius) border bg-card p-3 sm:p-4">
			<h2 class="flex min-w-0 items-start gap-2 border-b pb-3 text-base font-semibold wrap-anywhere">
				<CirclePlay class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<span>{title}</span>
			</h2>
			<p class="text-muted-foreground text-sm">
				{t(viewer.scope === 'physio' ? 'ui.ws.media_plan.from_physio' : 'ui.ws.media_plan.from_spitex')} · {lang.day(
					p.startsOn,
				)} – {lang.day(p.through)}
			</p>
			{#if p.instruction}<p class="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{p.instruction}</p>{/if}
			{#if resume && selected?.id !== p.id}<Button
					class="h-auto min-h-11 w-full min-w-0 justify-start whitespace-normal px-3 py-2 text-start [overflow-wrap:anywhere]"
					variant="outline"
					onclick={() => play(p, p.position?.index ?? 0, p.position?.seconds ?? 0)}
				>
					<Play class="size-4 shrink-0" aria-hidden="true" />{p.position
						? t('ui.ws.media_plan.continue', { title: resume.title })
						: t('ui.ws.media_plan.start')}
				</Button>{/if}
			{#if p.targets.length > 1}<ol class="grid min-w-0 list-decimal grid-cols-1 gap-2 pl-6">
					{#each p.targets as target (target.id)}<li>
							<button
								class="max-w-full text-start underline [overflow-wrap:anywhere]"
								onclick={() =>
									play(
										p,
										p.clips.findIndex((c) => group(c) === target.id),
									)}
							>
								{target.title}
							</button>
						</li>{/each}
				</ol>{/if}
			{#if selected?.id === p.id}
				{@const start = p.clips[selected.index]}
				{#if start}
					{#key p.id + ':' + selected.index}<MediaPlayer
							context={{ tenantId: viewer.tenantId, scope: viewer.scope }}
							clips={p.clips}
							showTitle={p.clips.some((clip) => clip.title !== title)}
							{t}
							startAt={{ versionId: start.versionId, seconds: selected.seconds, index: selected.index }}
							onProgress={(pos) => report(p, pos.versionId, pos.seconds, pos.index)}
							canPreviewDemo={async (id) =>
								(await repo.plans()).some((plan) => plan.id === p.id && plan.clips.some((c) => c.versionId === id))}
						/>
					{/key}{/if}{/if}
		</article>
	{:else}<p class="text-muted-foreground text-sm">{t('ui.ws.media_plan.empty')}</p>{/each}
	{#if progressError}<p role="status">{t('ui.ws.media_plan.position_failed')}</p>{/if}{/if}
