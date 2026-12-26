<script lang="ts">
	import ClipQueue from './ClipQueue.svelte';
	import { videoCover } from '#lib/platform/media-cover';
	import Repeat from '@lucide/svelte/icons/repeat';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import {
		openPlayback,
		extendPlayback,
		type MediaSession,
		type PlayerClip,
		type PlayerContext,
		type PlayerPosition,
	} from '../../data/media-playback.ts';
	import { attachVideo, saveMediaData } from '../../platform/video-playback.ts';

	let {
		context,
		clips,
		t,
		startAt,
		onProgress,
		showTitle = true,
		canPreviewDemo,
	}: {
		context: PlayerContext;
		clips: readonly PlayerClip[];
		t: (key: ProductTranslationKey) => string;
		showTitle?: boolean;
		startAt?: PlayerPosition;
		onProgress?: (position: PlayerPosition) => void;
		canPreviewDemo?: (id: string) => Promise<boolean>;
	} = $props();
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
	let wasPrepared = false,
		pauseTimer: ReturnType<typeof setTimeout> | undefined,
		prepared: { id: string; key: string; value: MediaSession } | undefined;
	const patientPlayback = $derived(context.scope === 'physio' && !context.editing);
	let scopeKey = $derived(JSON.stringify([context.tenantId, context.scope, context.playlistVersionId]));
	function clipContext(ctx: PlayerContext, clip: PlayerClip) {
		return {
			...ctx,
			example: clip.example,
			playlistVersionId:
				clip.playlistVersionId === undefined ? ctx.playlistVersionId : (clip.playlistVersionId ?? undefined),
		};
	}
	let initialized = '';
	let activeIndex = -1;
	function report(force = false) {
		if (index !== activeIndex || !selected || !video || !Number.isFinite(video.currentTime) || video.readyState === 0)
			return;
		position = video.currentTime;
		if (force || Date.now() - lastReport >= 5000) {
			lastReport = Date.now();
			onProgress?.({ versionId: selected.versionId, seconds: position, index });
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
	let renewCurrent: (() => void) | undefined;

	$effect(() => {
		const key = scopeKey;
		const ids = clips.map((c) => [c.versionId, c.playlistVersionId].join('/')).join(',');
		const initKey = key + ids;
		if (initialized === initKey) return;
		initialized = initKey;
		clearTimeout(pauseTimer);
		prepared = undefined;
		repeat = 0;
		const start = untrack(() => startAt);
		const first =
			start?.index !== undefined && clips[start.index]?.versionId === start.versionId
				? start.index
				: clips.findIndex((c) => c.versionId === start?.versionId);
		position = first >= 0 ? start!.seconds : 0;
		playWhenReady = false;
		index = Math.max(0, first);
	});
	$effect(() => {
		const ctx = { ...context },
			clip = selected,
			key = scopeKey + JSON.stringify(clip?.playlistVersionId);
		void retry;
		if (!clip) return;
		const ctl = new AbortController();
		const binding = new AbortController();
		let timer: ReturnType<typeof setTimeout>, expiry: ReturnType<typeof setTimeout>;
		loading = true;
		error = false;
		session = undefined;
		wasPrepared = false;
		function fail() {
			if (ctl.signal.aborted) return;
			report(true);
			loading = false;
			error = true;
			binding.abort();
			session = undefined;
			clearTimeout(timer);
			clearTimeout(expiry);
		}
		let renewing = false;
		function schedule(expires: number) {
			clearTimeout(timer);
			clearTimeout(expiry);
			const remaining = expires - Date.now();
			if (remaining <= 0) {
				fail();
				return false;
			}
			expiry = setTimeout(fail, remaining);
			if (remaining > 15000) timer = setTimeout(refresh, remaining - 7000);
			return true;
		}
		async function refresh() {
			const active = session;
			if (!active || renewing || ctl.signal.aborted || binding.signal.aborted) return;
			renewing = true;
			try {
				const expires = await extendPlayback(active, clip.versionId, ctl.signal, canPreviewDemo);
				if (!ctl.signal.aborted && !binding.signal.aborted) schedule(expires);
			} catch {
				fail();
			} finally {
				renewing = false;
			}
		}
		renewCurrent = ctx.preview ? undefined : refresh;
		const element = video;
		function mediaError() {
			if (element?.error && element.getAttribute('src')) fail();
		}
		element?.addEventListener('error', mediaError);
		async function load() {
			try {
				const cached = prepared;
				prepared = undefined;
				const current =
					cached?.id === clip.versionId && cached.key === key && cached.value.expires > Date.now() + 10000
						? cached.value
						: await openPlayback(clipContext(ctx, clip), clip.versionId, ctl.signal, canPreviewDemo);
				if (ctl.signal.aborted) return;
				session = current;
				activeIndex = index;
				if (!ctx.preview && !schedule(current.expires)) return;
				await attachVideo(video, current, binding.signal, fail);
				if (!ctl.signal.aborted) loading = false;
			} catch {
				fail();
			}
		}
		void untrack(load);
		return () => {
			renewCurrent = undefined;
			activeIndex = -1;
			element?.removeEventListener('error', mediaError);
			ctl.abort();
			binding.abort();
			clearTimeout(timer);
			clearTimeout(expiry);
			clearTimeout(pauseTimer);
		};
	});
	async function progress() {
		report();
		const next = clips[index + 1];
		const key = scopeKey + JSON.stringify(next?.playlistVersionId);
		if (
			!session ||
			!next ||
			wasPrepared ||
			saveMediaData() ||
			!Number.isFinite(video.duration) ||
			video.duration - video.currentTime > 5
		)
			return;
		wasPrepared = true;
		try {
			const value = await openPlayback(
				clipContext(context, next),
				next.versionId,
				new AbortController().signal,
				canPreviewDemo,
			);
			if (
				key === scopeKey + JSON.stringify(clips[index + 1]?.playlistVersionId) &&
				clips[index + 1]?.versionId === next.versionId
			)
				prepared = { id: next.versionId, key, value };
		} catch {
			/* Validate again on selection. */
		}
	}
	onMount(() => {
		const visibility = () => {
			if (document.hidden) report(true);
			else renewCurrent?.();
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
				class="aspect-video max-h-[65dvh] w-full min-w-0 rounded-lg bg-black"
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
