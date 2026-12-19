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
	import MediaHeader from './MediaHeader.svelte';
	import EditorialForm from './EditorialForm.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let { scope }: { scope: MediaScope } = $props();
	const workspace = useWorkspace();
	let index = $state<EditorialIndex | null>(null),
		selection = $state<{ id: string; kind: EditorialKind; draft: EditorialDetails; key: string } | null>(null);
	let error = $state(''),
		saved = $state(false),
		busy = $state(false);
	const canEdit = $derived(workspace.session.can(mediaPermission(scope, 'edit')));
	let record = $state<EditorialRecord | null>(null);
	let selectedRequest = 0;
	let filter = $state('');
	/** Filled in by the open form: whether it holds unsaved changes. */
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
		saved = false;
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
		saved = true;
	}
	onMount(() => {
		void load();
	});
</script>

{#snippet uploadAction()}<Button
		variant="outline"
		size="sm"
		onclick={() => document.getElementById('editorial-upload-file')?.click()}
	>
		<Upload />{workspace.t('ui.ws.editorial.new_video')}
	</Button>{/snippet}
<MediaHeader actions={canEdit && workspace.remote ? uploadAction : undefined} />
<div class="grid w-full min-w-0 gap-4">
	{#if error}<div role="alert" class="flex flex-wrap items-center gap-2 text-sm">
			{error}
			<Button variant="outline" size="sm" onclick={load}>{workspace.t('ui.ws.media.reload')}</Button>
		</div>{/if}
	{#if index}
		<div class="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
			<div class="grid min-w-0 gap-4 lg:sticky lg:top-4">
				{#if canEdit}<section
						class="bg-card grid min-w-0 gap-3 rounded-(--detail-radius) border p-3"
						aria-labelledby="editorial-contents"
					>
						<h2 id="editorial-contents" class="flex items-center gap-2 border-b pb-3 text-sm font-semibold">
							<Clapperboard aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />{workspace.t(
								'ui.ws.editorial.contents',
							)}
						</h2>
						{#if workspace.remote}<MediaUpload
								{scope}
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
				<section
					class="bg-card grid min-w-0 gap-2 rounded-(--detail-radius) border p-2"
					aria-labelledby="editorial-library"
				>
					<div class="flex min-w-0 flex-wrap items-center gap-2 border-b ps-1 pb-2">
						<h2 id="editorial-library" class="flex items-center gap-2 text-sm font-semibold">
							<ListVideo aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />{workspace.t(
								'ui.ws.editorial.library',
							)}
						</h2>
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
										class="hover:bg-muted/60 aria-[current=true]:bg-muted aria-[current=true]:ring-border grid w-full min-w-0 grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2.5 rounded-lg px-2 py-2 text-start aria-[current=true]:ring-1"
										aria-current={active ? 'true' : undefined}
										onclick={() => choose(r.kind + '/' + r.id)}
									>
										{#if r.kind === 'playlist'}<ListVideo class="text-muted-foreground size-4" aria-hidden="true" />
										{:else}<Video class="text-muted-foreground size-4" aria-hidden="true" />{/if}
										<span class="grid min-w-0">
											<span class="truncate text-sm {active ? 'font-semibold' : 'font-medium'}">{r.title}</span>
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
												? 'bg-destructive'
												: r.currentVersionId
													? 'bg-success'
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
						entry={{ scope, kind: selection.kind, id: selection.id, initial: selection.draft, record }}
						{index}
						notice={saved ? workspace.t('ui.ws.editorial.saved') : ''}
						{done}
					/>{/key}
			{:else}<EmptyState
					icon={Clapperboard}
					title={workspace.t('ui.ws.editorial.none_selected')}
					description={workspace.t(
						!canEdit
							? 'ui.ws.editorial.none_selected_read'
							: workspace.remote
								? 'ui.ws.editorial.none_selected_hint'
								: 'ui.ws.editorial.none_selected_edit',
					)}
				/>{/if}
		</div>{:else if busy}<p role="status">{workspace.t('ui.loading')}</p>{/if}
</div>
