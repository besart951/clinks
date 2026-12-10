<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Film from '@lucide/svelte/icons/film';
	import X from '@lucide/svelte/icons/x';
	import DropZone from '#lib/components/common/DropZone.svelte';
	import PillSelect from '#lib/components/common/PillSelect.svelte';
	import { languageOptions } from '#lib/features/media/languages';
	import { newId } from '@clinks/domain/ids';
	import type { MediaScope } from '@clinks/domain/media';
	import { mediaUploadInput } from '@clinks/contracts/media-uploads';
	import { MediaUploads, type RecentMediaUpload } from '../../data/media-upload.ts';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		scope,
		inputId,
		onready,
	}: {
		scope: MediaScope;
		/** The file field's id, so a button elsewhere (the page's «Neues Video») can open the file dialog. */
		inputId?: string;
		onready: (id: string) => void;
	} = $props();
	const workspace = useWorkspace();
	const t = (key: string) => workspace.t(key);
	const client = workspace.remote;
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
	{#if !file && !resume}<DropZone
			id={inputId}
			label={t('ui.media.upload.choose')}
			hint={t('ui.media.upload.formats')}
			accept="video/mp4,video/quicktime,video/webm"
			disabled={busy}
			onpick={(picked) => {
				pendingId = undefined;
				file = picked;
				title ||= picked.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
			}}
		/>{:else}<form
			class="grid min-w-0 animate-[rise_var(--dur-2)_var(--ease-out)] gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void send();
			}}
		>
			<div class="bg-muted/40 flex min-w-0 items-center gap-2 rounded-lg border px-3 py-1.5">
				<Film class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
				<span class="min-w-0 flex-1 truncate text-xs font-medium">{file?.name ?? resume?.title}</span>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={t('ui.media.upload.clear')}
					disabled={busy}
					onclick={() => {
						resume = null;
						pendingId = undefined;
						title = '';
						file = undefined;
					}}
				>
					<X />
				</Button>
			</div>
			<!-- A resumed upload keeps its title and language; a new title or language is a new upload (a new id). -->
			<fieldset class="grid min-w-0 gap-1" disabled={busy || !!resume}>
				<div class="flex min-w-0 items-center justify-between gap-2">
					<label for="{id}-title" class="text-muted-foreground text-xs font-medium">{t('ui.media.upload.title')}</label>
					<PillSelect
						label={t('ui.media.upload.language')}
						bind:value={
							() => language,
							(next) => {
								pendingId = undefined;
								language = next;
							}
						}
						options={languageOptions(workspace.i18n.locale, language)}
					/>
				</div>
				<Input id="{id}-title" required maxlength={240} oninput={() => (pendingId = undefined)} bind:value={title} />
			</fieldset>
			{#if resume && !file}<DropZone
					label={t('ui.media.upload.choose')}
					accept="video/mp4,video/quicktime,video/webm"
					disabled={busy}
					onpick={(picked) => (file = picked)}
				/>{/if}
			<Button type="submit" class="w-full" disabled={busy || !file}>
				{t(resume ? 'ui.media.upload.resume' : 'ui.media.upload.start')}
			</Button>
			{#if busy}<progress
					class="accent-primary w-full"
					max="1"
					value={progress}
					aria-label={t('ui.media.upload.progress')}
				></progress>{/if}
		</form>{/if}
	{#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
	<ul class="divide-y text-sm empty:hidden">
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
{:else}<p class="text-muted-foreground rounded-lg border border-dashed px-4 py-5 text-center text-xs">
		{t('ui.media.upload.demo')}
	</p>{/if}
