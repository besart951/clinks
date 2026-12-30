<script lang="ts">
	import ClipQueue from './ClipQueue.svelte';
	import { videoCover } from '#lib/platform/media-cover';
	import Repeat from '@lucide/svelte/icons/repeat';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { playbackGateway } from '../../composition/media/playback.ts';
	import { PlaybackQueueAccess, playbackScope, resumeClip, type PlaybackQueue } from '../../features/media/playback.ts';
	import { type MediaSession, type PlayerPosition } from '../../data/media/playback.ts';
	import { attachVideo, saveMediaData } from '../../platform/video-playback.ts';

	let {
		playlist,
		t,
		showTitle = true,
		progression,
	}: {
		playlist: PlaybackQueue;
		t: (key: ProductTranslationKey) => string;
		showTitle?: boolean;
		progression?: { startAt: PlayerPosition; onProgress: (position: PlayerPosition) => void };
	} = $props();
	const { context, clips } = $derived(playlist);
	const access = new PlaybackQueueAccess(playbackGateway);
	let index = $state(0),
		video = $state<HTMLVideoElement>(null!),
		session = $state<MediaSession>(),
		error = $state(false),
		loading = $state(true);
	let selected = $derived(clips[index]),
		retry = $state(0),
		repeat = 0,
		lastReport = 0,
		position = 0,
		playWhenReady = false;
	let pauseTimer: ReturnType<typeof setTimeout> | undefined;
	const patientPlayback = $derived(context.scope === 'physio' && !context.editing);
	const scopeKey = $derived(playbackScope(context));
	let initialized = '';
	let activeIndex = -1;
	function report(force = false) {
		if (index !== activeIndex || !selected || !video || !Number.isFinite(video.currentTime) || video.readyState === 0)
			return;
		position = video.currentTime;
		if (force || Date.now() - lastReport >= 5000) {
			lastReport = Date.now();
			progression?.onProgress({ versionId: selected.versionId, seconds: position, index });
		}
	}
	export function frame() {
		return videoCover(video);
	}
	export function jump(i: number) {
		if (i !== index) move(i, false);
	}
	function move(next: number, play: boolean) {
		if (!clips[next]) return;
		report(true);
		clearTimeout(pauseTimer);
		repeat = 0;
		position = 0;
		playWhenReady = play;
		index = next;
	}
	function ended() {
		report(true);
		const clip = selected;
		if (!clip) return;
		if (++repeat < (clip.repetitions ?? 1)) {
			pauseTimer = setTimeout(
				() => {
					video.currentTime = 0;
					void video.play().catch(() => {});
				},
				(clip.pauseSeconds ?? 0) * 1000,
			);
		} else if (clips[index + 1]) pauseTimer = setTimeout(() => move(index + 1, true), (clip.pauseSeconds ?? 0) * 1000);
	}
	function restore() {
		if (position > 0 && Number.isFinite(video.duration)) video.currentTime = Math.min(position, video.duration);
		if (playWhenReady) {
			playWhenReady = false;
			void video.play().catch(() => {});
		}
	}
	let current: ReturnType<PlaybackQueueAccess['select']> | undefined;

	$effect(() => {
		const key = scopeKey;
		const ids = clips.map((c) => [c.versionId, c.playlistVersionId].join('/')).join(',');
		const initKey = key + ids;
		if (initialized === initKey) return;
		initialized = initKey;
		clearTimeout(pauseTimer);
		repeat = 0;
		lastReport = 0;
		const start = resumeClip(
			clips,
			untrack(() => progression?.startAt),
		);
		position = start.seconds;
		playWhenReady = false;
		index = start.index;
	});
	$effect(() => {
		const clip = selected;
		const element = video;
		const selectedIndex = index;
		const source = playlist;
		void retry;
		if (!clip || !element) return;
		loading = true;
		error = false;
		session = undefined;
		const selection = access.select(source, clip, () => {
			report(true);
			clearTimeout(pauseTimer);
			activeIndex = -1;
			loading = false;
			error = true;
			session = undefined;
		});
		current = selection;
		const { lease } = selection;
		function mediaError() {
			if (element.error && element.getAttribute('src')) lease.fail();
		}
		element.addEventListener('error', mediaError);
		async function load() {
			try {
				const authorized = await selection.load();
				if (lease.signal.aborted) return;
				session = authorized;
				activeIndex = selectedIndex;
				await attachVideo(element, authorized, lease.signal, () => lease.fail());
				if (!lease.signal.aborted) loading = false;
			} catch {
				lease.fail();
			}
		}
		void untrack(load);
		return () => {
			current = undefined;
			activeIndex = -1;
			element.removeEventListener('error', mediaError);
			lease.close();
			clearTimeout(pauseTimer);
		};
	});
	function progress() {
		report();
		const next = clips[index + 1];
		if (
			!session ||
			!next ||
			saveMediaData() ||
			!Number.isFinite(video.duration) ||
			video.duration - video.currentTime > 5
		)
			return;
		void current?.prepare(next);
	}
	onMount(() => {
		const visibility = () => {
			if (document.hidden) report(true);
			else void current?.lease.renew();
		};
		document.addEventListener('visibilitychange', visibility);
		return () => {
			report(true);
			document.removeEventListener('visibilitychange', visibility);
		};
	});
</script>

{#if selected}
	{@const queue = !context.editing && clips.length > 1}
	<div class="grid min-w-0 grid-cols-1 items-start gap-4 {queue ? 'md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}">
		<section class="grid min-w-0 grid-cols-1 gap-3 wrap-anywhere" aria-label={t('ui.media.player.title')}>
			{#if showTitle}<h3 class="min-w-0 break-words font-semibold">{selected.title}</h3>{/if}
			<video
				width="1280"
				height="720"
				class="aspect-video h-auto max-h-[65dvh] w-full min-w-0 rounded-lg bg-black"
				aria-label={selected.title}
				bind:this={video}
				controls
				controlslist={patientPlayback ? 'nodownload' : undefined}
				draggable={patientPlayback ? false : undefined}
				style:-webkit-touch-callout={patientPlayback ? 'none' : undefined}
				oncontextmenu={(event) => {
					if (patientPlayback) event.preventDefault();
				}}
				ondragstart={(event) => {
					if (patientPlayback) event.preventDefault();
				}}
				playsinline
				crossorigin="use-credentials"
				preload="metadata"
				poster={selected.cover ?? session?.poster}
				onloadedmetadata={restore}
				ontimeupdate={() => void progress()}
				onpause={() => report(true)}
				onended={ended}
			>
				{#if session?.captions}<track
						kind="captions"
						src={session.captions}
						srclang={selected.language ?? 'de-CH'}
						label={t('ui.media.player.captions')}
						default
					/>{/if}
			</video>
			{#if error}<p role="alert">{t('ui.media.player.unavailable')}</p>
				<Button type="button" variant="outline" onclick={() => retry++}>
					{t('ui.media.player.retry')}
				</Button>{:else if loading}<p role="status">
					{t('ui.media.player.loading')}
				</p>{/if}
			{#if session?.demo && !context.preview}<p class="text-sm text-muted-foreground">
					{t('ui.media.player.demo')}
				</p>{/if}
			{#if !context.editing}{#if selected.instructions}<p class="whitespace-pre-line break-words">
						{selected.instructions}
					</p>{/if}
				<div
					class="flex flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal"
				>
					{#if clips.length > 1}<Button
							type="button"
							variant="outline"
							disabled={index === 0}
							onclick={() => move(index - 1, false)}
						>
							<ArrowLeft aria-hidden="true" />{t('ui.media.player.previous')}
						</Button>{/if}
					<Button
						type="button"
						variant="outline"
						disabled={error || loading}
						onclick={() => {
							clearTimeout(pauseTimer);
							repeat = 0;
							video.currentTime = 0;
							void video.play().catch(() => {});
						}}
					>
						<Repeat aria-hidden="true" />{t('ui.media.player.repeat')}
					</Button>
					{#if clips.length > 1}<Button
							type="button"
							variant="outline"
							disabled={index + 1 >= clips.length}
							onclick={() => move(index + 1, false)}
						>
							{t('ui.media.player.next')}<ArrowRight aria-hidden="true" />
						</Button>{/if}
				</div>{/if}
		</section>
		{#if queue}<ClipQueue {clips} current={index} select={jump} />{/if}
	</div>
{/if}
