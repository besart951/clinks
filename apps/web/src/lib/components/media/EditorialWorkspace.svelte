<script lang="ts">
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import { onMount } from 'svelte';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Plus from '@lucide/svelte/icons/plus';
	import Upload from '@lucide/svelte/icons/upload';
	import Video from '@lucide/svelte/icons/video';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { mediaPermission, type MediaScope } from '@clinks/domain/media';
	import { newId } from '@clinks/domain/ids';
	import {
		newEditorialDraft,
		type EditorialKind,
		type EditorialDetails,
		type EditorialRecord,
		type EditorialIndex,
	} from '@clinks/contracts/media-editorial';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import MediaUpload from './MediaUpload.svelte';
	import EditorialForm from './EditorialForm.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { scope }: { scope: MediaScope } = $props();
	const workspace = useWorkspace();
	let index = $state<EditorialIndex | null>(null),
		selection = $state<{ id: string; kind: EditorialKind; draft: EditorialDetails; key: string } | null>(null);
	let error = $state(''),
		notice = $state(''),
		busy = $state(false);
	const canEdit = $derived(workspace.session.can(mediaPermission(scope, 'edit')));
	let record = $state<EditorialRecord | null>(null);
	let selectedRequest = 0;
	let filter = $state('');
	/** Filled in by the open form: whether it holds unsaved changes. */
	let status = $state<{ dirty: () => boolean }>({ dirty: () => false });
	const shown = $derived(
		(index?.records ?? []).filter((r) => r.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase())),
	);
	async function load() {
		busy = true;
		error = '';
		try {
			index = await workspace.mediaEditorial.list(scope);
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	function select(kind: EditorialKind, id: string, draft: EditorialDetails, row: EditorialRecord | null = null) {
		selectedRequest++;
		record = row;
		selection = { kind, id, draft, key: newId<string>() };
		notice = '';
	}

	async function read(kind: EditorialKind, id: string, next: (r: EditorialRecord) => void) {
		const seq = ++selectedRequest;
		error = '';
		try {
			const row = await workspace.mediaEditorial.get(scope, kind, id);
			if (seq === selectedRequest) next(row);
		} catch (e) {
			if (seq === selectedRequest) error = workspace.message(e);
		}
	}
	function choose(id: string) {
		const r = index?.records.find((r) => r.kind + '/' + r.id === id);
		if (r) void read(r.kind, r.id, (row) => select(row.kind, row.id, row.draft, row));
	}
	function selectSource(versionId: string) {
		const src = index?.sources.find((s) => s.id === versionId);
		if (!src) return;
		if (index?.records.some((r) => r.kind === 'video' && r.id === src.assetId))
			void read('video', src.assetId, (row) =>
				select('video', src.assetId, { ...row.draft, sourceVersionId: versionId }, row),
			);
		else select('video', src.assetId, newEditorialDraft(src.title, src.id, src.language));
	}
	async function done(r: EditorialRecord) {
		await load();
		select(r.kind, r.id, r.draft, r);
		notice = workspace.t('ui.ws.editorial.saved');
	}
	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto grid w-full min-w-0 max-w-6xl gap-4">
	<div class="flex min-w-0 flex-wrap items-center gap-3">
		<h1 class="text-3xl font-semibold">{workspace.t('ui.ws.editorial.heading.' + scope)}</h1>
		{#if selection}
			{@const dirty = status.dirty()}
			<span class="text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs">
				<span class="size-1.5 rounded-full {dirty ? 'bg-amber-500' : 'bg-emerald-600'}" aria-hidden="true"></span>
				{workspace.t(dirty ? 'ui.ws.editorial.status_dirty' : 'ui.ws.editorial.status_saved')}
			</span>
		{/if}
		{#if canEdit && workspace.remote}<Button
				variant="outline"
				size="sm"
				class="ms-auto"
				onclick={() => document.getElementById('editorial-upload-file')?.click()}
			>
				<Upload />{workspace.t('ui.ws.editorial.new_video')}
			</Button>{/if}
	</div>
	{#if error}<div role="alert" class="flex flex-wrap items-center gap-2 text-sm">
			{error}
			<Button variant="outline" size="sm" onclick={load}>{workspace.t('ui.ws.media.reload')}</Button>
		</div>{/if}
	{#if index}
		<div class="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
			<div class="grid min-w-0 gap-4 lg:sticky lg:top-4">
				{#if canEdit}<section
						class="bg-card grid min-w-0 gap-3 rounded-xl border p-4"
						aria-labelledby="editorial-contents"
					>
						<h2 id="editorial-contents" class="text-sm font-semibold">{workspace.t('ui.ws.editorial.contents')}</h2>
						{#if workspace.remote}<MediaUpload
								{scope}
								client={workspace.remote}
								t={(k) => workspace.t(k)}
								locale={workspace.i18n.locale}
								inputId="editorial-upload-file"
								onready={async (id) => {
									await load();
									selectSource(id);
								}}
							/>{/if}
						{#if index.sources.length}<SearchPicker
								value=""
								size="sm"
								placeholder={workspace.t('ui.ws.editorial.choose_video')}
								label={workspace.t('ui.ws.editorial.choose_video')}
								options={index.sources.map((r) => ({
									value: r.id,
									label: r.title,
									detail: r.language + ' · ' + r.durationSeconds + ' s',
								}))}
								onchange={selectSource}
							/>{/if}
					</section>{/if}
				<section class="bg-card grid min-w-0 gap-2 rounded-xl border p-2" aria-labelledby="editorial-library">
					<div class="flex min-w-0 items-center gap-2 ps-2">
						<h2 id="editorial-library" class="text-sm font-semibold">{workspace.t('ui.ws.editorial.library')}</h2>
						{#if canEdit}<Button
								variant="ghost"
								size="sm"
								class="ms-auto"
								disabled={busy}
								onclick={() => select('playlist', newId<string>(), newEditorialDraft())}
							>
								<Plus />{workspace.t('ui.ws.editorial.create')}
							</Button>{/if}
					</div>
					{#if index.records.length > 8}<label class="sr-only" for="editorial-filter">
							{workspace.t('ui.ws.editorial.filter')}
						</label><Input
							id="editorial-filter"
							type="search"
							class="h-8"
							bind:value={filter}
							placeholder={workspace.t('ui.ws.editorial.filter')}
						/>{/if}
					{#if shown.length}<ul class="grid max-h-[28rem] min-w-0 gap-0.5 overflow-y-auto">
							{#each shown as r (r.kind + '/' + r.id)}
								{@const active = selection?.kind === r.kind && selection.id === r.id}
								<li>
									<button
										type="button"
										class="hover:bg-muted/60 grid w-full min-w-0 grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2.5 rounded-lg px-2 py-2 text-start {active
											? 'bg-muted'
											: ''}"
										aria-current={active ? 'true' : undefined}
										onclick={() => choose(r.kind + '/' + r.id)}
									>
										{#if r.kind === 'playlist'}<ListVideo class="text-muted-foreground size-4" aria-hidden="true" />
										{:else}<Video class="text-muted-foreground size-4" aria-hidden="true" />{/if}
										<span class="grid min-w-0">
											<span class="truncate text-sm font-medium">{r.title}</span>
											<span class="text-muted-foreground truncate text-xs">
												{workspace.t('ui.ws.editorial.' + r.kind)} · {workspace.t(
													r.blocked
														? 'ui.ws.editorial.list_blocked'
														: r.currentVersionId
															? 'ui.ws.editorial.list_published'
															: 'ui.ws.editorial.list_draft',
												)}
											</span>
										</span>
										<span
											class="size-1.5 rounded-full {r.blocked
												? 'bg-red-500'
												: r.currentVersionId
													? 'bg-emerald-600'
													: 'bg-muted-foreground/40'}"
											aria-hidden="true"
										></span>
									</button>
								</li>{/each}
						</ul>{:else}<p class="text-muted-foreground px-2 pb-2 text-xs">
							{workspace.t('ui.ws.editorial.library_empty')}
						</p>{/if}
				</section>
			</div>
			{#if selection}
				{#key selection.key}<EditorialForm
						{scope}
						kind={selection.kind}
						id={selection.id}
						initial={selection.draft}
						{record}
						{index}
						{notice}
						bind:status
						{done}
					/>{/key}
			{:else}<EmptyState
					icon={Clapperboard}
					title={workspace.t('ui.ws.editorial.none_selected')}
					description={workspace.t(
						canEdit ? 'ui.ws.editorial.none_selected_hint' : 'ui.ws.editorial.none_selected_read',
					)}
				/>{/if}
		</div>{:else if busy}<p role="status">{workspace.t('ui.loading')}</p>{/if}
</div>
