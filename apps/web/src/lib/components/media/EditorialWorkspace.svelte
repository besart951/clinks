<script lang="ts">
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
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
		notice = $state(''),
		busy = $state(false);
	const canEdit = $derived(workspace.session.can(mediaPermission(scope, 'edit')));
	let record = $state<EditorialRecord | null>(null);
	let selectedRequest = 0;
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

<MediaHeader />
<div class="grid w-full min-w-0 gap-4">
	{#if error}<div role="alert">
			{error}
			<Button variant="outline" onclick={load}>{workspace.t('ui.ws.media.reload')}</Button>
		</div>{/if}
	{#if index}
		<div class="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
			<section class="grid min-w-0 gap-3 rounded-xl border p-4" aria-label={workspace.t('ui.ws.editorial.contents')}>
				<h2 class="font-semibold">{workspace.t('ui.ws.editorial.contents')}</h2>
				{#if index.records.length}<SearchPicker
						value={record ? record.kind + '/' + record.id : ''}
						label={workspace.t('ui.ws.editorial.choose')}
						placeholder={workspace.t('ui.ws.editorial.choose')}
						options={index.records.map((r) => ({
							value: r.kind + '/' + r.id,
							label: r.title,
							detail: workspace.t('ui.ws.editorial.' + r.kind),
						}))}
						onchange={choose}
					/>{/if}
				{#if canEdit}
					{#if workspace.remote}<MediaUpload
							{scope}
							client={workspace.remote}
							t={(k) => workspace.t(k)}
							onready={async (id) => {
								await load();
								selectSource(id);
							}}
						/>{/if}
					{#if index.sources.length}<SearchPicker
							value=""
							placeholder={workspace.t('ui.ws.editorial.choose_video')}
							label={workspace.t('ui.ws.editorial.choose_video')}
							options={index.sources.map((r) => ({
								value: r.id,
								label: r.title,
								detail: r.language + ' · ' + r.durationSeconds + ' s',
							}))}
							onchange={selectSource}
						/>{/if}
					<Button
						variant="outline"
						disabled={busy}
						onclick={() => select('playlist', newId<string>(), newEditorialDraft())}
					>
						{workspace.t('ui.ws.editorial.create')}
					</Button>
				{/if}
			</section>
			{#if selection}
				<section class="grid min-w-0 gap-3 rounded-xl border p-4">
					<h2 class="font-semibold">{workspace.t('ui.ws.editorial.' + selection.kind)}</h2>
					{#if record?.blocked}<p role="status">{workspace.t('ui.ws.editorial.blocked')}</p>{/if}
					{#key selection.key}<EditorialForm
							{scope}
							kind={selection.kind}
							id={selection.id}
							initial={selection.draft}
							{record}
							{index}
							{done}
						/>{/key}
					{#if notice}<p role="status" class="text-sm">{notice}</p>{/if}
				</section>{:else}<EmptyState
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
