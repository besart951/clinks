<script lang="ts">
	import EmptyState from '#lib/components/common/EmptyState.svelte';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import { onMount } from 'svelte';
	import Settings from '@lucide/svelte/icons/settings';
	import MediaSettingsForm from '#lib/components/settings/MediaSettingsForm.svelte';
	import { configurableMediaScopes } from '#lib/features/settings/media';
	import MediaShelf from './MediaShelf.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Upload from '@lucide/svelte/icons/upload';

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
		selection = $state<{
			id: string;
			kind: EditorialKind;
			draft: EditorialDetails;
			record: EditorialRecord | null;
			key: string;
		} | null>(null);
	let error = $state(''),
		saved = $state(false),
		busy = $state(false);
	const canEdit = $derived(workspace.session.can(mediaPermission(scope, 'edit')));

	let selectedRequest = 0;
	let filter = $state('');
	let settings = $state(false);
	let editor = $state<EditorialForm>();
	const previewing = $derived(editor?.previewing() ?? false);
	function canLeave() {
		if (!editor?.pending()) {
			error = '';
			return true;
		}
		error = workspace.t('ui.ws.studio.unsaved');
		return false;
	}
	async function examples() {
		if (!canLeave()) return;
		busy = true;
		try {
			await workspace.mediaEditorial.examples?.();
			await load();
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}

	const shown = $derived.by(() => {
		const rows = [...(index?.records ?? [])];
		const card = editor?.draftCard();
		if (card) {
			const i = rows.findIndex((row) => row.id === card.id && row.kind === card.kind);
			if (i < 0) rows.unshift(card);
			else rows[i] = card;
		}
		return rows.filter((r) => r.title.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
	});
	async function load() {
		busy = true;
		error = '';
		try {
			index = await workspace.mediaEditorial.list(scope);
			const first = index.records.find((r) => r.kind === 'playlist') ?? index.records[0];
			if (!selection && first) choose(first.kind + '/' + first.id);
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	function select(kind: EditorialKind, id: string, draft: EditorialDetails, row: EditorialRecord | null = null) {
		error = '';
		selectedRequest++;

		selection = { kind, id, draft, record: row, key: newId<string>() };
		saved = false;
	}

	async function read(kind: EditorialKind, id: string, next: (r: EditorialRecord) => void) {
		const seq = ++selectedRequest;
		error = '';
		try {
			const row = await workspace.mediaEditorial.get(scope, kind, id);
			if (seq === selectedRequest && canLeave()) next(row);
		} catch (e) {
			if (seq === selectedRequest) error = workspace.message(e);
		}
	}
	function choose(id: string) {
		const r = index?.records.find((r) => r.kind + '/' + r.id === id);
		if (r && canLeave()) void read(r.kind, r.id, (row) => select(row.kind, row.id, row.draft, row));
	}
	function selectSource(versionId: string) {
		const src = index?.sources.find((s) => s.id === versionId);
		if (!src || !canLeave()) return;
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

<div hidden={previewing}>
	<MediaHeader>
		{#snippet actions()}
			{#if configurableMediaScopes(workspace).includes(scope)}
				<Button
					variant="outline"
					size="sm"
					aria-label={workspace.t('ui.ws.media.settings')}
					title={workspace.t('ui.ws.media.settings')}
					aria-expanded={settings}
					onclick={() => (settings = !settings)}
				>
					<Settings />
				</Button>
			{/if}
			{#if canEdit}
				<Button
					variant="outline"
					size="sm"
					disabled={busy}
					onclick={() => {
						if (canLeave()) select('playlist', newId<string>(), newEditorialDraft());
					}}
				>
					<Plus />{workspace.t('ui.ws.editorial.create')}
				</Button>
				{#if workspace.remote}<Button
						size="sm"
						onclick={() => document.getElementById('editorial-upload-file')?.click()}
					>
						<Upload />{workspace.t('ui.ws.editorial.new_video')}
					</Button>
				{:else if scope === 'physio' && workspace.session.can('physio.media.publish') && !index?.records.length}<Button
						size="sm"
						disabled={busy}
						onclick={examples}
					>
						{workspace.t('ui.ws.studio.samples')}
					</Button>{/if}
			{/if}
		{/snippet}
	</MediaHeader>
</div>
<div class="grid w-full min-w-0 grid-cols-1 gap-4">
	{#if settings && configurableMediaScopes(workspace).includes(scope)}<div hidden={previewing}>
			<MediaSettingsForm {scope} onchange={load} />
		</div>{/if}
	{#if error && !previewing}<div role="alert" class="flex flex-wrap items-center gap-2 text-sm">
			{error}
			<Button variant="outline" size="sm" onclick={load}>{workspace.t('ui.ws.media.reload')}</Button>
		</div>{/if}
	{#if index}
		<div hidden={previewing}>
			<div class="flex min-w-0 flex-wrap items-center gap-3">
				<h2 class="me-auto text-lg font-semibold">{workspace.t('ui.ws.studio.studio')}</h2>
				{#if index.records.length > 8}<Input
						aria-label={workspace.t('ui.ws.editorial.filter')}
						type="search"
						class="h-8 max-w-52"
						bind:value={filter}
						placeholder={workspace.t('ui.ws.editorial.filter')}
					/>{/if}
				{#if canEdit}<div class="grid min-w-0 max-w-full gap-2 sm:w-80">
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
					</div>{/if}
			</div>
		</div>
		{#if !previewing}<MediaShelf rows={shown} kind="playlist" current={selection?.id} {choose} />
			{#if !shown.length && filter}<p role="status">{workspace.t('ui.ws.editorial.library_empty')}</p>{/if}
		{/if}{#if selection}
			{#key selection.key}<EditorialForm
					bind:this={editor}
					entry={{ scope, kind: selection.kind, id: selection.id, initial: selection.draft, record: selection.record }}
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
		{#if !previewing}<MediaShelf rows={shown} kind="video" current={selection?.id} {choose} />{/if}{:else if busy}<p
			role="status"
		>
			{workspace.t('ui.loading')}
		</p>{/if}
</div>
