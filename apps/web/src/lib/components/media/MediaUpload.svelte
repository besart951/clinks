<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import FileButton from '#lib/components/common/FileButton.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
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
	const id = $props.id();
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
		pendingId = undefined;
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
		class="@container grid gap-3"
		onsubmit={(e) => {
			e.preventDefault();
			void send();
		}}
	>
		<FileButton
			label={t('ui.media.upload.choose')}
			accept="video/mp4,video/quicktime,video/webm"
			disabled={busy}
			onpick={(files) => {
				pendingId = undefined;
				file = files[0];
			}}
		/>
		<!-- The form sits in a side column: its fields go side by side by its own width, not the window's. -->
		<div class="grid gap-3 @md:grid-cols-[minmax(0,1fr)_10rem]">
			<FormField id="{id}-title" label={t('ui.media.upload.title')}>
				<Input
					id="{id}-title"
					required
					maxlength={240}
					oninput={() => (pendingId = undefined)}
					bind:value={title}
					disabled={busy || !!resume}
				/>
			</FormField>
			<FormField id="{id}-language" label={t('ui.media.upload.language')}>
				<Input
					id="{id}-language"
					required
					minlength={2}
					maxlength={35}
					oninput={() => (pendingId = undefined)}
					bind:value={language}
					disabled={busy || !!resume}
				/>
			</FormField>
		</div>
		<div class="flex flex-wrap gap-2">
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
		</div>
		{#if busy}<progress
				class="accent-primary w-full"
				max="1"
				value={progress}
				aria-label={t('ui.media.upload.progress')}
			></progress>{/if}
	</form>
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<ul class="divide-y text-sm">
		{#each rows as row (row.id)}
			<li class="grid gap-1.5 py-2">
				<span class="min-w-0 font-medium break-words">{row.title}</span>
				<span class="flex flex-wrap items-center justify-between gap-2">
					<span class="text-muted-foreground">{t(`ui.media.upload.status.${row.status}`)}</span>
					{#if row.status === 'uploading'}<Button disabled={busy} variant="outline" size="sm" onclick={() => pick(row)}>
							{t('ui.media.upload.resume')}
						</Button>{:else if row.status === 'failed' && row.failure === 'processing'}<Button
							disabled={busy}
							variant="outline"
							size="sm"
							onclick={() => void retry(row)}
						>
							{t('ui.media.upload.retry')}
						</Button>{:else if row.status === 'failed'}<span class="text-destructive">
							{t('ui.media.upload.invalid')}
						</span>{:else if row.status === 'ready'}<Button variant="outline" size="sm" onclick={() => onready(row.id)}>
							{t('ui.media.upload.ready')}
						</Button>{/if}
				</span>
			</li>
		{/each}
	</ul>
{:else}<p class="text-muted-foreground text-sm">{t('ui.media.upload.demo')}</p>{/if}
