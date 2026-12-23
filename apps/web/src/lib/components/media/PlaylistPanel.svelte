<script lang="ts">
	import { MediaUploads } from '#lib/data/media-upload';
	import { enqueueUpload, PlaylistUpload } from '#lib/features/media/playlist-upload.svelte';
	import DropZone from '#lib/components/common/DropZone.svelte';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { mediaLocale, type EditorialIndex, type PlaylistEntry } from '@clinks/contracts/media-editorial';
	import type { PlaylistDraft } from '#lib/features/media/playlist-draft.svelte';
	import { mediaDuration } from '#lib/features/media/duration';
	import { clipFor } from '#lib/features/media/playlist-clip';
	import SortableList from '#lib/components/common/SortableList.svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import X from '@lucide/svelte/icons/x';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import PlaylistOptions from './PlaylistOptions.svelte';
	let {
		model,
		index,
		actions,
	}: {
		model: PlaylistDraft;
		index: EditorialIndex;
		actions: {
			creating: boolean;
			confirm: () => Promise<void>;
			select: () => Promise<void>;
			load: () => Promise<void>;
		};
	} = $props();
	const workspace = useWorkspace();
	const t = (name: string) => workspace.t('ui.ws.physio_studio.' + name);
	const names = $derived(new Intl.DisplayNames([workspace.i18n.locale], { type: 'language' }));
	const clip = (e: PlaylistEntry) => clipFor(index, e, model.copy.locale);
	const label = (e: PlaylistEntry) =>
		clip(e)?.title ||
		e.texts?.[model.copy.locale]?.title ||
		e.pendingTitle ||
		workspace.t('ui.ws.editorial.unavailable');
	let adding = $state(false);
	const sources = $derived(
		index.published.filter((v) => v.kind === 'video' && index.records.some((r) => !r.blocked && r.id === v.ownerId)),
	);
	const original = $derived(
		index.sources.filter((s) => !index.records.some((r) => r.kind === 'video' && r.id === s.assetId)),
	);
	function start(job: PlaylistUpload, file?: File) {
		if (!workspace.remote) return;
		job.target.uploads.set(job.entryId, job);
		void job.run(new MediaUploads(workspace.remote, 'physio'), file, actions.load, workspace.t('error.validation'));
	}
	function choose(id: string) {
		model.add(id, original.find((v) => v.id === id)?.title);
		adding = false;
		void actions.select();
	}
</script>

<form
	class="grid gap-3"
	onsubmit={(e) => {
		e.preventDefault();
		if (actions.creating && model.draft.title.trim()) void actions.confirm();
	}}
>
	<div class="flex items-center gap-1">
		<Input
			id="playlist-title"
			class="min-w-0 h-10 px-1 text-lg font-semibold md:text-base {actions.creating
				? ''
				: 'bg-transparent dark:bg-transparent border-transparent shadow-none hover:border-input'}"
			aria-label={t('name')}
			placeholder={t('name')}
			value={model.copy.text.title}
			maxlength={240}
			oninput={(e) => {
				model.copy.update({ title: e.currentTarget.value });
				if (!actions.creating) model.changed();
			}}
		/>
		{#if !actions.creating}<button
				type="button"
				aria-label={t('name')}
				class="p-2 text-muted-foreground"
				onclick={() => document.getElementById('playlist-title')?.focus()}
			>
				<Pencil class="size-4" />
			</button>{/if}
	</div>
	<div class="flex flex-wrap gap-1 rounded-xl bg-muted p-1 w-fit">
		{#each mediaLocale.options as code (code)}
			<button
				type="button"
				aria-label={names.of(code)}
				aria-pressed={model.copy.locale === code}
				class="text-xs font-medium rounded-lg py-1.5 px-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:bg-accent"
				onclick={() => model.copy.choose(code, actions.creating)}
			>
				{code.toUpperCase()}{code === model.copy.primary ? ' · ' + t('original') : ''}
			</button>
		{/each}
	</div>
	{#if actions.creating}
		<p class="text-sm text-muted-foreground">{t('empty')}</p>
		<Button type="submit" disabled={!model.draft.title.trim() || model.saving}>{t('create')}</Button>
		{#if model.error}<p role="alert">{model.error}</p>{/if}
	{/if}
</form>
{#if !actions.creating}
	<label class="flex justify-between gap-2 items-center text-sm text-muted-foreground">
		{t('abo')}
		<Switch
			checked={!!model.draft.inSubscription}
			onCheckedChange={(checked) => {
				model.draft.inSubscription = checked;
				if (checked) model.draft.packageEligible = true;
				model.changed();
			}}
		/>
	</label>
	{#if workspace.remote}
		<DropZone
			label={t('upload')}
			hint={t('uploadhint')}
			accept="video/mp4,video/quicktime,video/webm"
			multiple
			onpick={(file) => {
				start(enqueueUpload(model, file), file);
				void actions.select();
			}}
		/>
	{:else}
		<button
			type="button"
			class="grid w-full place-items-center gap-2 rounded-lg border border-dashed py-6 text-sm hover:bg-muted"
			onclick={() => (adding = true)}
		>
			<Plus class="size-6 text-muted-foreground" />{workspace.t('ui.ws.studio.add_source')}
		</button>
	{/if}
	{#each model.draft.entries.filter((e) => e.pendingTitle) as pending (pending.entryId)}
		{@const job = model.uploads.get(pending.entryId!)}
		<div class="grid min-w-0 gap-1 text-xs">
			<span class="wrap-anywhere" role="status">
				{pending.pendingTitle} · {t(job?.state ?? (clip(pending) ? 'ready' : 'pending'))}
			</span>
			{#if job?.state === 'failed'}<span role="alert">{job.error}</span><Button
					size="sm"
					variant="outline"
					onclick={() => start(job)}
				>
					{t('retry')}
				</Button>
			{:else if !job && !clip(pending) && workspace.remote}<DropZone
					label={t('retry')}
					onpick={(file) =>
						start(new PlaylistUpload(model, pending.mediaVersionId, pending.entryId!, pending.pendingTitle!), file)}
				/>{/if}
		</div>
	{/each}
	<div class="space-y-3">
		<h2 class="text-sm font-semibold">{t('queue')} ({model.draft.entries.length})</h2>
		{#if model.draft.entries.length}
			<SortableList
				bind:items={
					() => model.draft.entries,
					(items) => {
						model.draft.entries = items;
						model.changed();
					}
				}
				{label}
				itemClass="rounded-lg border bg-muted/50 ps-1 transition-colors has-[[aria-current=true]]:border-primary/70 has-[[aria-current=true]]:bg-primary/10"
			>
				{#snippet row(entry, i)}
					{@const v = clip(entry)}
					<div class="flex items-center gap-1 min-w-0">
						<button
							type="button"
							id={'exercise-' + entry.entryId}
							class="flex items-center justify-between gap-2 min-w-0 flex-1 py-3 text-left"
							aria-current={model.selected === entry.entryId}
							onclick={() => {
								model.selected = entry.entryId;
								void actions.select();
							}}
						>
							<span class="grid min-w-0 gap-1.5">
								<span class="text-sm font-semibold wrap-anywhere">{i + 1}. {label(entry)}</span>
								<span class="flex flex-wrap gap-1 text-xs tabular-nums">
									{#if v?.duration}<span class="px-1.5 py-0.5 rounded bg-foreground/5">
											{mediaDuration(v.duration, workspace.i18n.locale)}
										</span>{/if}
									<span class="px-1.5 py-0.5 rounded bg-foreground/5">{entry.repetitions}×</span>
									<span class="px-1.5 py-0.5 rounded bg-foreground/5">
										{entry.pauseSeconds}s {workspace.t('ui.ws.editorial.pause_short')}
									</span>
								</span>
							</span>
							{#if v?.cover}<img
									class="w-1/4 max-w-28 aspect-video rounded-md object-cover"
									src={v.cover}
									alt=""
								/>{/if}
						</button>
						<Button
							variant="ghost"
							size="icon"
							class="size-7"
							aria-label={t('remove') + ' · ' + label(entry)}
							onclick={() => model.remove(entry)}
						>
							<X />
						</Button>
					</div>
				{/snippet}
			</SortableList>
		{/if}
		{#if adding || !model.draft.entries.length}
			<SearchPicker
				value=""
				size="sm"
				label={workspace.t('ui.ws.studio.add_source')}
				placeholder={t('add')}
				options={[
					...sources.map((s) => ({ value: s.id, label: s.draft.title, detail: s.draft.language })),
					...original.map((s) => ({ value: s.id, label: s.title, detail: s.language })),
				]}
				onchange={choose}
			/>
		{:else}
			<Button size="sm" variant="outline" class="w-full border-dashed" onclick={() => (adding = true)}>
				<Plus />{t('add')}
			</Button>
		{/if}
	</div>
	<PlaylistOptions {model} {index} refresh={actions.load} />
{/if}
