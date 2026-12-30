<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { Input } from '@clinks/ui/components/ui/input';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { regions, type EditorialIndex } from '@clinks/contracts/media-editorial';
	import type { PlaylistDraft } from '#lib/features/media/playlist-draft.svelte';
	import { clipFor } from '#lib/features/media/playlist-clip';
	import MediaPlayer from './MediaPlayer.svelte';
	import CoverEditor from './CoverEditor.svelte';
	import RegionPicker from './RegionPicker.svelte';
	let {
		model,
		index,
		preview = false,
		onback,
	}: { model: PlaylistDraft; index: EditorialIndex; preview?: boolean; onback: () => Promise<void> } = $props();
	const workspace = useWorkspace();
	const t = (name: string) => workspace.t('ui.ws.physio_studio.' + name);
	const locale = $derived(model.copy.locale);
	const entry = $derived(model.active);
	const video = $derived(index.published.find((v) => v.id === entry?.mediaVersionId)?.draft);
	const clips = $derived(
		(preview ? model.draft.entries : entry ? [entry] : []).flatMap((e) => clipFor(index, e, locale) ?? []),
	);
	const context = $derived({
		tenantId: workspace.session.tenantId!,
		scope: 'physio' as const,
		editing: !preview,
		preview: (id: string) => workspace.mediaEditorial.preview('physio', id),
	});
	let player = $state<MediaPlayer>();
	function update(key: 'title' | 'instructions', value: string) {
		if (!entry) return;
		const text = { title: '', instructions: '', ...entry.texts?.[locale], [key]: value };
		entry.texts = { ...entry.texts, [locale]: text };
		if (!text.title && !text.instructions) delete entry.texts[locale];
		model.changed();
	}
	function adjust(key: 'repetitions' | 'pauseSeconds', value: number) {
		if (!entry) return;
		entry[key] = Math.min(
			key === 'repetitions' ? 100 : 3600,
			Math.max(key === 'repetitions' ? 1 : 0, Math.round(value) || 0),
		);
		model.changed();
	}
</script>

<div class="grid grid-cols-1 gap-4">
	{#if !preview}
		<Button variant="ghost" class="justify-self-start @min-[56rem]:hidden" onclick={onback}>
			<span aria-hidden="true">←</span>{t('list')}
		</Button>
	{/if}
	{#if !preview && entry && (clips[0] || entry.pendingTitle)}
		<div class="flex flex-wrap items-center gap-1 text-sm font-semibold">
			<label for="exercise-title">{t('edit')} ·</label>
			<Input
				id="exercise-title"
				class="min-w-32 flex-1 px-1 h-9 bg-transparent dark:bg-transparent border-transparent shadow-none hover:border-input"
				aria-label={t('exercise')}
				maxlength={240}
				value={entry.texts?.[locale]?.title ||
					video?.translations?.[locale]?.title ||
					(entry.pendingTitle ? entry.pendingTitle : video?.language.startsWith(locale) ? video.title : '')}
				placeholder={clips[0]?.title ?? entry.pendingTitle}
				oninput={(e) => update('title', e.currentTarget.value)}
			/>
		</div>
	{/if}
	{#if clips[0] && !model.record?.blocked}
		{#key preview ? 'preview' : entry?.entryId}
			<MediaPlayer bind:this={player} playlist={{ context, clips }} t={(key) => workspace.t(key)} showTitle={preview} />
		{/key}
		{#if !preview && entry}
			<div class="space-y-2">
				<label for="exercise-instructions" class="text-xs font-medium">
					{t('instructions')} ({locale.toUpperCase()})
				</label>
				<Textarea
					id="exercise-instructions"
					class="min-h-28 leading-relaxed"
					maxlength={5000}
					value={entry.texts?.[locale]?.instructions ?? ''}
					placeholder={video?.translations?.[locale]?.instructions ||
						video?.instructions ||
						workspace.t('ui.ws.editorial.instructions_placeholder')}
					oninput={(e) => update('instructions', e.currentTarget.value)}
				/>
				{#if entry.texts?.[locale]?.instructions}<Button
						variant="link"
						class="px-0"
						size="sm"
						onclick={() => update('instructions', '')}
					>
						{t('reset')}
					</Button>{/if}
			</div>
			<div class="grid grid-cols-2 gap-3">
				{#each ['repetitions', 'pauseSeconds'] as const as key (key)}
					{@const label = t(key === 'repetitions' ? 'reps' : 'pause')}
					<div class="space-y-1">
						<label for={'exercise-' + key} class="text-xs font-medium">{label}</label>
						<div class="flex items-center rounded-md border bg-muted/30">
							<Button
								variant="ghost"
								size="icon"
								aria-label={label + ' −'}
								onclick={() => adjust(key, entry![key] - (key === 'repetitions' ? 1 : 5))}
							>
								−
							</Button>
							<Input
								type="number"
								id={'exercise-' + key}
								class="text-center px-0 border-none shadow-none bg-transparent dark:bg-transparent"
								min={key === 'repetitions' ? 1 : 0}
								max={key === 'repetitions' ? 100 : 3600}
								value={entry[key]}
								onchange={(e) => {
									adjust(key, e.currentTarget.valueAsNumber);
									e.currentTarget.value = String(entry![key]);
								}}
							/>
							<Button
								variant="ghost"
								size="icon"
								aria-label={label + ' +'}
								onclick={() => adjust(key, entry![key] + (key === 'repetitions' ? 1 : 5))}
							>
								+
							</Button>
						</div>
					</div>
				{/each}
			</div>
			<div class="space-y-2">
				<h3 class="text-xs font-medium">{t('tags')}</h3>
				<RegionPicker
					value={entry.regions ?? video?.fields?.bodyRegion}
					suggestions={regions([...(index.regions ?? []), ...model.draft.entries.map((item) => item.regions)])}
					onchange={(v) => {
						if (entry) {
							entry.regions = v ?? '';
							model.changed();
						}
					}}
				/>
			</div>
			<CoverEditor
				bind:cover={
					() => model.draft.cover,
					(v) => {
						model.draft.cover = v;
						model.changed();
					}
				}
				frame={() => player!.frame()}
			/>
		{/if}
	{:else}
		<p class="text-sm text-muted-foreground">
			{entry?.pendingTitle
				? t(model.uploads.get(entry.entryId!)?.state ?? 'pending')
				: workspace.t(model.draft.entries.length ? 'ui.ws.editorial.unavailable' : 'ui.ws.editorial.entries_empty')}
		</p>
	{/if}
</div>
