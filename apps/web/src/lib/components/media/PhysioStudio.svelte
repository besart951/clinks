<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { SvelteMap } from 'svelte/reactivity';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { PlaylistDraft } from '#lib/features/media/playlist-draft.svelte';
	import type { EditorialIndex } from '@clinks/contracts/media-editorial';
	import Settings from '@lucide/svelte/icons/settings';
	import Eye from '@lucide/svelte/icons/eye';
	import Plus from '@lucide/svelte/icons/plus';
	import ListMusic from '@lucide/svelte/icons/list-music';
	import MediaHeader from './MediaHeader.svelte';
	import EditorialWorkspace from './EditorialWorkspace.svelte';
	import PlaylistPanel from './PlaylistPanel.svelte';
	import ExercisePanel from './ExercisePanel.svelte';
	import PlaylistFooter from './PlaylistFooter.svelte';
	import MediaSettingsForm from '#lib/components/settings/MediaSettingsForm.svelte';
	import { configurableMediaScopes } from '#lib/features/settings/media';
	const workspace = useWorkspace();
	const t = (name: string) => workspace.t('ui.ws.physio_studio.' + name);
	const api = workspace.mediaEditorial;
	const cache = new SvelteMap<string, PlaylistDraft>();
	let index = $state.raw<EditorialIndex>();
	let current = $state<PlaylistDraft>();
	let filter = $state('');
	let error = $state('');
	let mode = $state<'edit' | 'preview' | 'settings' | 'videos'>('edit');
	let detail = $state(false);
	let creating = $state<string>();
	let request = 0,
		loadId = 0;
	const playlists = $derived(index?.records.filter((r) => r.kind === 'playlist') ?? []);
	const rows = $derived.by(() => {
		const items = playlists.map((r) => ({
			id: r.id,
			title: r.title,
			count: r.count,
			blocked: r.blocked,
			inAbo: !!index?.published.find((p) => p.id === r.currentVersionId)?.draft.inSubscription,
			live: !!r.currentVersionId,
			changed: r.unpublished,
		}));
		for (const model of cache.values()) {
			const found = items.find((r) => r.id === model.id);
			const row = {
				id: model.id,
				title: model.draft.title,
				count: model.draft.entries.length,
				blocked: !!model.record?.blocked,
				inAbo: !!found?.inAbo,
				live: !!model.record?.currentVersionId,
				changed:
					!model.record?.currentVersionId ||
					model.dirty ||
					model.record.revision !== index?.records.find((r) => r.id === model.id)?.revision ||
					!!found?.changed,
			};
			if (found) Object.assign(found, row);
			else items.unshift(row);
		}
		return items.filter((r) => r.title.toLowerCase().includes(filter.trim().toLowerCase()) || r.id === creating);
	});
	function select(model: PlaylistDraft) {
		if (current !== model) void current?.flush();
		current = model;
		cache.set(model.id, model);
		detail = false;
		mode = 'edit';
		error = '';
	}
	async function choose(id: string) {
		const seq = ++request;
		const cached = cache.get(id);
		if (cached) {
			select(cached);
			return;
		}
		try {
			const record = await api.get('physio', 'playlist', id);
			if (seq === request) select(new PlaylistDraft(api, (e) => workspace.message(e), record));
		} catch (e) {
			if (seq === request) error = workspace.message(e);
		}
	}
	async function load() {
		const seq = ++loadId;
		try {
			const next = await api.list('physio');
			if (seq !== loadId) return;
			index = next;
			if (!current && playlists[0]) await choose(playlists[0].id);
		} catch (e) {
			error = workspace.message(e);
		}
	}
	async function create() {
		++request;
		filter = '';
		const model = (creating && cache.get(creating)) || new PlaylistDraft(api, (e) => workspace.message(e));
		creating = model.id;
		select(model);
		await tick();
		document.getElementById('playlist-title')?.focus();
	}
	async function confirm(model: PlaylistDraft) {
		model.changed();
		await model.flush();
		if (model.record) {
			creating = undefined;
			await load();
		}
	}
	async function examples() {
		try {
			await api.examples?.();
			await load();
		} catch (e) {
			error = workspace.message(e);
		}
	}
	async function show(value: boolean) {
		detail = value && document.getElementById('playlist-columns')!.clientWidth < 896;
		await tick();
		if (value) {
			if (detail) document.getElementById('playlist-columns')?.scrollIntoView({ block: 'start' });
			document.getElementById('exercise-title')?.focus({ preventScroll: true });
		} else {
			const trigger = document.getElementById('exercise-' + current?.selected);
			trigger?.focus({ preventScroll: true });
			trigger?.scrollIntoView({ block: 'nearest' });
		}
	}
	afterNavigate(({ from }) => {
		if (from?.route.id?.endsWith('/offers')) void load();
	});
	onMount(() => {
		void load();
		return () => {
			for (const model of cache.values()) model.dispose();
		};
	});
</script>

{#each cache.values() as target (target.id)}
	{#each target.uploads.values() as upload (upload.id)}
		{#if upload.state !== 'ready'}<button
				class="flex flex-wrap gap-2 items-center text-sm rounded-md bg-muted p-2 mb-1"
				onclick={() => select(target)}
			>
				<span class="wrap-anywhere">{target.draft.title} · {upload.title} · {t(upload.state)}</span>
				{#if upload.state === 'uploading'}<progress max="100" value={upload.percent}></progress>{upload.percent}%{/if}
			</button>{/if}
	{/each}
{/each}
{#if mode === 'videos'}
	<Button
		size="sm"
		variant="outline"
		onclick={() => {
			mode = 'edit';
			void load();
		}}
	>
		← {workspace.t('ui.ws.studio.playlists')}
	</Button>
	<EditorialWorkspace scope="physio" videosOnly />
{:else}
	<MediaHeader>
		{#snippet actions()}
			{#if index?.activeSubscription}<span
					class="text-xs font-medium text-success bg-success/10 rounded-full px-2 py-1"
				>
					{t('active')}
				</span>{/if}{#if mode === 'preview'}
				<Button variant="outline" size="sm" onclick={() => (mode = 'edit')}>{workspace.t('ui.ws.studio.back')}</Button>
			{:else}
				{#if configurableMediaScopes(workspace).includes('physio')}
					<Button
						size="icon"
						variant="outline"
						aria-label={workspace.t('ui.ws.media.settings')}
						aria-expanded={mode === 'settings'}
						onclick={() => (mode = mode === 'settings' ? 'edit' : 'settings')}
					>
						<Settings />
					</Button>
				{/if}
				{#if current?.draft.entries.length}
					<Button size="sm" variant="outline" onclick={() => (mode = 'preview')}>
						<Eye />{workspace.t('ui.ws.studio.view')}
					</Button>
				{/if}
				<Button size="sm" onclick={create}><Plus />{t('new')}</Button>
			{/if}
		{/snippet}
	</MediaHeader>
	{#if error}<p role="alert">{error}</p>{/if}
	{#if mode === 'settings'}<MediaSettingsForm scope="physio" onchange={load} />{/if}
	{#if index}
		{#if mode === 'preview' && current}
			<div class="mx-auto grid max-w-3xl gap-3">
				<span class="text-muted-foreground text-sm">{t('draft')}</span>
				<h2 class="font-semibold text-xl">{current.copy.text.title || current.draft.title}</h2>
				<p>{current.copy.text.instructions}</p>
				<ExercisePanel model={current} {index} preview onback={() => show(false)} />
			</div>
		{:else}
			<div id="playlist-columns" class="@container scroll-mt-16">
				<div
					class="mobile-panel grid min-w-0 @min-[56rem]:grid-cols-[minmax(12rem,22%)_minmax(0,1fr)_minmax(0,1fr)] @min-[56rem]:h-[calc(100dvh-9rem)] @min-[56rem]:min-h-[36rem] border-y divide-y @min-[56rem]:divide-y-0 @min-[56rem]:divide-x"
				>
					<aside
						class="min-w-0 p-3 max-md:p-4 space-y-3 @min-[56rem]:overflow-y-auto @min-[56rem]:block {detail
							? 'hidden'
							: ''}"
					>
						<div class="flex justify-between items-center">
							<h2 class="text-sm max-md:text-base font-semibold">{workspace.t('ui.ws.studio.playlists')}</h2>
							<span class="text-xs text-muted-foreground">({playlists.length})</span>
						</div>
						<Input type="search" class="h-9" aria-label={t('search')} placeholder={t('search')} bind:value={filter} />
						<div class="grid gap-2 max-h-48 overflow-y-auto @min-[56rem]:max-h-none">
							{#each rows as row (row.id)}
								<div
									class="rounded-lg border p-2.5 min-w-0 {row.id === current?.id
										? 'bg-primary/10 border-primary/60 shadow-[inset_3px_0_var(--primary)]'
										: 'bg-muted/50 hover:bg-muted'}"
								>
									{#if current && row.id === current.id}
										{@const selected = current}
										<Input
											class="h-7 px-0 text-sm font-semibold border-transparent shadow-none bg-transparent dark:bg-transparent"
											aria-label={workspace.t('ui.ws.studio.card_title')}
											value={selected.copy.text.title}
											placeholder={t('name')}
											maxlength={240}
											oninput={(e) => {
												selected.copy.update({ title: e.currentTarget.value });
												if (creating !== selected.id) selected.changed();
											}}
										/>
									{:else}
										<button
											class="flex w-full items-center justify-between text-left gap-1 text-sm font-semibold wrap-anywhere min-h-7"
											onclick={() => choose(row.id)}
										>
											{row.title || t('name')}<ListMusic
												aria-hidden="true"
												class="size-4 shrink-0 text-muted-foreground"
											/>
										</button>
									{/if}
									<div class="text-xs text-muted-foreground flex flex-wrap gap-1 mt-1">
										{row.count === 1 ? t('one') : workspace.t('ui.ws.physio_studio.count', { count: row.count })} ·
										<span class={row.live && !row.changed && !row.blocked ? 'text-success' : ''}>
											{row.blocked
												? workspace.t('ui.ws.editorial.blocked')
												: row.changed
													? t('draft')
													: row.inAbo
														? t('in_abo')
														: t('live')}
										</span>
										{#if cache.get(row.id)?.error}<span class="text-destructive">{t('failed')}</span>{/if}
									</div>
								</div>
							{:else}<p class="text-sm text-muted-foreground">{t('none')}</p>{/each}
						</div>
						{#if api.examples && !index.records.length && workspace.session.can('physio.media.publish')}<Button
								class="h-auto whitespace-normal"
								variant="outline"
								size="sm"
								onclick={examples}
							>
								{workspace.t('ui.ws.studio.samples')}
							</Button>{/if}
						<Button variant="ghost" class="w-full text-muted-foreground" size="sm" onclick={() => (mode = 'videos')}>
							{t('videos')}
						</Button>
					</aside>
					{#if current}
						{@const model = current}
						{#key model.id}
							<div
								class="min-w-0 p-4 space-y-4 @min-[56rem]:overflow-y-auto @min-[56rem]:block {detail ? 'hidden' : ''}"
							>
								<PlaylistPanel
									{model}
									{index}
									actions={{
										creating: creating === model.id,
										confirm: () => confirm(model),
										select: () => show(true),
										load,
									}}
								/>
							</div>
							<section class="min-h-0 min-w-0 flex-col @min-[56rem]:flex {detail ? 'flex' : 'hidden'}">
								<div class="min-w-0 flex-1 @min-[56rem]:overflow-y-auto p-4">
									{#if !page.route.id?.endsWith('/offers')}<ExercisePanel
											{model}
											{index}
											onback={() => show(false)}
										/>{/if}
								</div>
								{#if creating !== model.id}<PlaylistFooter {model} {index} refresh={load} />{/if}
							</section>
							{#if !detail && creating !== model.id}<div class="@min-[56rem]:hidden">
									<PlaylistFooter {model} {index} refresh={load} />
								</div>{/if}
						{/key}
					{:else}
						<div
							class="p-6 @min-[56rem]:col-span-2 flex flex-col items-center justify-center gap-3 text-muted-foreground"
						>
							<ListMusic class="size-8" />
							<p>{t('empty')}</p>
						</div>
					{/if}
				</div>
			</div>
		{/if}
	{/if}
{/if}
