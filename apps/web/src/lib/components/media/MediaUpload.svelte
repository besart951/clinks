<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { newId } from '@clinks/domain/ids';
	import type { MediaScope } from '@clinks/domain/media';
	import type { ProductTranslationKey } from '@clinks/i18n-types';
	import { mediaUploadInput } from '@clinks/contracts/media-uploads';
	import type { ApiClient } from '../../data/api-client.ts';
	import { MediaUploads, type RecentMediaUpload } from '../../data/media-upload.ts';
	let {
		scope,
		client,
		t,
		onready,
	}: {
		scope: MediaScope;
		client: ApiClient | null;
		t: (k: ProductTranslationKey) => string;
		onready: (id: string) => void;
	} = $props();
	let repo = $derived(client ? new MediaUploads(client, scope) : null);
	let title = $state(''),
		language = $state('de-CH'),
		file = $state<File>(),
		resume = $state<RecentMediaUpload | null>(null);
	let rows = $state<RecentMediaUpload[]>([]),
		error = $state(''),
		progress = $state(0),
		busy = $state(false);
	let active: AbortController | undefined;
	let pendingId: string | undefined;
	async function refresh(r: MediaUploads) {
		const latest = await r.recent();
		if (r === repo) rows = latest;
	}
	onMount(() => {
		let running = false,
			stopped = false;
		async function poll() {
			const r = repo;
			if (!r || running || stopped) return;
			running = true;
			try {
				await refresh(r);
			} catch (e) {
				if (!stopped) error = (e as Error).message;
			} finally {
				running = false;
			}
		}
		void poll();
		const timer = setInterval(() => {
			if (rows.some((x) => ['queued', 'processing'].includes(x.status))) void poll();
		}, 3000);
		return () => {
			stopped = true;
			clearInterval(timer);
			active?.abort();
		};
	});
	function pick(row: RecentMediaUpload) {
		resume = row;
		title = row.title;
		language = row.language;
		file = undefined;
		error = '';
	}
	async function send() {
		const r = repo;
		if (!file || !r || busy) return;
		const input = mediaUploadInput.safeParse({
			id: resume?.id ?? (pendingId ??= newId()),
			title,
			language,
			mime: file.type,
			sizeBytes: file.size,
		});
		if (!input.success) {
			error = t('error.validation');
			return;
		}
		busy = true;
		progress = 0;
		error = '';
		active = new AbortController();
		try {
			await r.send(
				input.data,
				file,
				(done, total) => {
					progress = done / total;
				},
				active.signal,
			);
			resume = null;
			pendingId = undefined;
			file = undefined;
			title = '';
		} catch (e) {
			if (!active.signal.aborted) error = (e as Error).message;
		} finally {
			busy = false;
			try {
				await refresh(r);
			} catch (e) {
				error = (e as Error).message;
			}
		}
	}
	async function retry(row: RecentMediaUpload) {
		const r = repo;
		if (!r || busy) return;
		busy = true;
		try {
			await r.retry(row.id);
			await refresh(r);
		} catch (e) {
			error = (e as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

{#if repo}
	<form
		class="grid gap-3"
		onsubmit={(e) => {
			e.preventDefault();
			void send();
		}}
	>
		<label>
			{t('ui.media.upload.choose')}<input
				type="file"
				accept="video/mp4,video/quicktime,video/webm"
				disabled={busy}
				required
				onchange={(e) => (file = e.currentTarget.files?.[0])}
			/>
		</label>
		<label>
			{t('ui.media.upload.title')}<input required maxlength="240" bind:value={title} disabled={busy || !!resume} />
		</label>
		<label>
			{t('ui.media.upload.language')}<input
				required
				minlength="2"
				maxlength="35"
				bind:value={language}
				disabled={busy || !!resume}
			/>
		</label>
		<Button type="submit" disabled={busy || !file}>
			{t(resume ? 'ui.media.upload.resume' : 'ui.media.upload.start')}
		</Button>
		{#if resume}<Button
				type="button"
				variant="ghost"
				disabled={busy}
				onclick={() => {
					resume = null;
					pendingId = undefined;
					title = '';
					file = undefined;
				}}
			>
				{t('ui.media.upload.new')}
			</Button>{/if}
		{#if busy}<progress max="1" value={progress} aria-label={t('ui.media.upload.progress')}></progress>{/if}
	</form>
	{#if error}<p role="alert">{error}</p>{/if}
	<ul>
		{#each rows as row (row.id)}
			<li class="flex min-w-0 flex-wrap items-center gap-2">
				<span class="break-words">{row.title}</span><span>{t(`ui.media.upload.status.${row.status}`)}</span>
				{#if row.status === 'uploading'}<Button disabled={busy} variant="outline" onclick={() => pick(row)}>
						{t('ui.media.upload.resume')}
					</Button>{:else if row.status === 'failed' && row.failure === 'processing'}<Button
						disabled={busy}
						variant="outline"
						onclick={() => void retry(row)}
					>
						{t('ui.media.upload.retry')}
					</Button>{:else if row.status === 'failed'}<span>
						{t('ui.media.upload.invalid')}
					</span>{:else if row.status === 'ready'}<Button variant="outline" onclick={() => onready(row.id)}>
						{t('ui.media.upload.ready')}
					</Button>{/if}
			</li>
		{/each}
	</ul>
{:else}<p>{t('ui.media.upload.demo')}</p>{/if}
