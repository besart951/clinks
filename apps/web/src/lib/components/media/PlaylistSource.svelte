<script lang="ts">
	import { Button } from '@clinks/ui/components/ui/button';
	import { mediaPermission, type MediaScope } from '@clinks/domain/media';
	import { newEditorialDraft, type EditorialIndex } from '@clinks/contracts/media-editorial';
	import { useWorkspace } from '#lib/workspace.svelte';
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import MediaUpload from './MediaUpload.svelte';
	import { onDestroy } from 'svelte';
	let {
		scope,
		index,
		refresh,
		playlist,
	}: {
		scope: MediaScope;
		index: EditorialIndex;
		refresh: () => Promise<EditorialIndex>;
		playlist: {
			add: (id: string) => void;
			count: (id: string) => number;
			revision: number;
			empty: boolean;
			disabled: boolean;
		};
	} = $props();
	const workspace = useWorkspace();
	type Source = EditorialIndex['sources'][number];
	let pending = $state<Source>(),
		busy = $state(false),
		added = $state<{ title: string; id: string; count: number; revision: number }>(),
		personal = $state(false),
		error = $state('');
	let disposed = false;
	onDestroy(() => {
		disposed = true;
	});
	const canPrepare = $derived(
		pending &&
			workspace.session.can(mediaPermission(scope, 'publish')) &&
			!index.records.some((r) => r.kind === 'video' && r.id === pending?.assetId),
	);
	function choose(id: string, library = index) {
		if (disposed || busy) return;
		added = undefined;
		personal = false;
		error = '';
		const src = library.sources.find((v) => v.id === id);
		if (!src) {
			error = workspace.t('ui.ws.editorial.unavailable');
			return;
		}
		const owner = library.records.find((r) => r.kind === 'video' && r.id === src.assetId);
		const clip = library.published.find((v) => v.id === owner?.currentVersionId && v.draft.sourceVersionId === id);
		if (clip && !owner?.blocked) append(clip.id, clip.draft.title);
		else pending = src;
	}
	function append(id: string, title: string) {
		if (disposed) return;
		playlist.add(id);
		pending = undefined;
		added = { title, id, count: playlist.count(id), revision: playlist.revision };
	}
	async function prepare() {
		if (!pending || !canPrepare || busy) return;
		const src = pending;
		busy = true;
		try {
			const saved = await workspace.mediaEditorial.save(scope, 'video', src.assetId, 0, {
				...newEditorialDraft(src.title, src.id, src.language),
				personalEligible: personal,
			});
			if (disposed) return;
			const published = await workspace.mediaEditorial.publish(scope, 'video', src.assetId, saved.revision);
			const latest = await refresh();
			if (published.currentVersionId && latest.published.some((v) => v.id === published.currentVersionId))
				append(published.currentVersionId, published.draft.title);
			else error = workspace.t('ui.ws.editorial.unavailable');
		} catch (e) {
			error = workspace.message(e);
			await refresh();
		} finally {
			busy = false;
		}
	}
</script>

<fieldset disabled={playlist.disabled || busy} class="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
	<legend class="sr-only">{workspace.t('ui.ws.studio.add_source')}</legend>
	<div class="flex min-w-0 flex-wrap items-center justify-between gap-2">
		<h2 class="text-base font-semibold">
			{workspace.t(playlist.empty ? 'ui.ws.studio.second' : 'ui.ws.studio.queue')}
		</h2>
		{#if index.sources.length}<div class="min-w-0 w-full sm:w-80">
				<SearchPicker
					value=""
					field={{
						size: 'sm',
						label: workspace.t('ui.ws.studio.add_source'),
						placeholder: workspace.t('ui.ws.studio.add_source'),
					}}
					source={{
						options: index.sources.map((r) => ({
							value: r.id,
							label:
								index.published.find(
									(v) => v.draft.sourceVersionId === r.id && index.records.some((row) => row.currentVersionId === v.id),
								)?.draft.title ?? r.title,
							detail: r.language + ' · ' + r.durationSeconds + ' s',
						})),
					}}
					onchange={(id) => choose(id)}
				/>
			</div>{/if}
	</div>
	{#if workspace.mediaUploads}<MediaUpload {scope} onready={async (id) => choose(id, await refresh())} />{/if}
	{#if pending}
		<div class="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-sm">
			<p class="min-w-0 flex-1 basis-60 wrap-anywhere" role="status">
				{workspace.t(canPrepare ? 'ui.ws.studio.confirm_source' : 'ui.ws.studio.needs_review', {
					title: pending.title,
				})}
			</p>
			{#if canPrepare}<SwitchRow
					bind:checked={personal}
					label={workspace.t('ui.ws.editorial.personal_eligible')}
					help={workspace.t('ui.ws.editorial.personal_eligible_hint')}
				/>{/if}
			<Button type="button" size="sm" variant="ghost" disabled={busy} onclick={() => (pending = undefined)}>
				{workspace.t('ui.ws.cancel')}
			</Button>
			{#if canPrepare}<Button
					type="button"
					size="sm"
					class="h-auto whitespace-normal"
					disabled={busy}
					onclick={prepare}
				>
					{workspace.t('ui.ws.studio.publish_source')}
				</Button>{/if}
		</div>
	{/if}
	{#if error}<p role="alert" class="text-sm text-destructive">{error}</p>{/if}
	{#if added && playlist.revision === added.revision && playlist.count(added.id) >= added.count}<p
			role="status"
			class="text-sm font-medium text-success wrap-anywhere"
		>
			{workspace.t('ui.ws.studio.added', { title: added.title })}
		</p>{/if}
</fieldset>
