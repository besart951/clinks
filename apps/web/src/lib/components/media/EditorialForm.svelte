<script lang="ts">
	import { newId } from '@clinks/domain/ids';
	import EditorialStage from './EditorialStage.svelte';
	import StudioAssignment from './StudioAssignment.svelte';
	import OfferManager from './OfferManager.svelte';
	import Eye from '@lucide/svelte/icons/eye';

	import { actionBar } from '@clinks/ui/kit/action-bar';
	import EditorialBlock from './EditorialBlock.svelte';
	import { tick, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';

	import EditorialMetadata from './EditorialMetadata.svelte';
	import { EditorialCopy } from '#lib/features/media/editorial-copy.svelte';
	import { mediaPermission } from '@clinks/domain/media';
	import { fieldMode } from '@clinks/domain/field-mode';
	import {
		editorialDetails,
		type EditorialDetails,
		type EditorialIndex,
		type EditorialRecord,
	} from '@clinks/contracts/media-editorial';
	import type { EditorialEntry, EditorialCard } from '#lib/features/media/editorial-entry';

	import EditorialAccess from './EditorialAccess.svelte';
	import ToggleChoice from '#lib/components/common/ToggleChoice.svelte';
	import EditorialHeading from './EditorialHeading.svelte';
	import EditorialEntries from './EditorialEntries.svelte';
	import EditorialPreview from './EditorialPreview.svelte';
	import EditorialValues from './EditorialValues.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		entry,
		index,
		notice = '',
		done,
	}: {
		entry: EditorialEntry;
		index: EditorialIndex;
		/** Shown in the footer while nothing has changed since (for example «Fassung gespeichert»). */
		notice?: string;
		done: (record: EditorialRecord) => Promise<void>;
	} = $props();
	const { scope, kind, id, record } = $derived(entry);
	const workspace = useWorkspace();
	let draft = $state<EditorialDetails>(untrack(() => structuredClone($state.snapshot(entry.initial))));
	let error = $state(''),
		busy = $state(false);
	const dirty = $derived(!record || JSON.stringify(draft) !== JSON.stringify(record.draft));
	/** Who may publish but not edit reads the draft as text, not as a locked form. */
	const canEdit = $derived(fieldMode(workspace.session, mediaPermission(scope, 'edit')) === 'edit'),
		canPublish = $derived(workspace.session.can(mediaPermission(scope, 'publish')));
	const videos = $derived(
		index.published.filter(
			(p) => p.kind === 'video' && index.records.some((r) => r.id === p.ownerId && r.kind === 'video' && !r.blocked),
		),
	);
	const trailerOptions = $derived(
		videos
			.filter(
				(v) =>
					v.draft.freePlayback &&
					v.draft.publicListing &&
					index.records.some((r) => r.currentVersionId === v.id) &&
					(kind !== 'video' || v.ownerId !== id),
			)
			.map((v) => ({ value: v.id, label: v.draft.title, detail: v.id.slice(-8) })),
	);
	const uid = $props.id();
	const copy = untrack(() => new EditorialCopy(() => draft, entry.locale));
	const creating = $derived(kind === 'playlist' && !record);
	export function language() {
		return copy.locale;
	}
	export function card(): EditorialCard {
		return {
			title: copy.text.title,
			rename: (title: string) => copy.update({ title }),
			busy,
			show: async (where: 'access' | 'queue') => {
				if (creating) return;
				access = where === 'access';
				await tick();
				document.getElementById(uid + '-options')?.scrollIntoView({ block: 'center' });
			},
		};
	}
	export function occurrences(id: string) {
		return draft.entries.filter((row) => row.mediaVersionId === id).length;
	}
	export function add(mediaVersionId: string) {
		panel = null;
		access = false;
		draft.entries = [...draft.entries, { entryId: newId<string>(), mediaVersionId, pauseSeconds: 0, repetitions: 1 }];
	}
	let access = $state(false);
	let panel = $state<'preview' | 'assignment' | 'offer' | null>(null);
	let stage = $state<EditorialStage>();
	export function previewing() {
		return panel === 'preview';
	}
	export function draftCard(): EditorialIndex['records'][number] | null {
		if (!dirty && copy.original) return null;
		const { cover, publicListing, freePlayback, personalEligible, packageEligible } = draft;
		return {
			id,
			kind,
			title:
				copy.text.title ||
				workspace.t(kind === 'playlist' ? 'ui.ws.studio.playlist_title' : 'ui.ws.editorial.title_placeholder'),
			cover,
			publicListing,
			freePlayback,
			personalEligible,
			packageEligible,
			unpublished: dirty || !!index.records.find((r) => r.id === id)?.unpublished,
			count: draft.entries.length,
			revision: record?.revision ?? 0,
			currentVersionId: record?.currentVersionId ?? null,
			blocked: record?.blocked ?? false,
		};
	}
	export function pending() {
		return busy || stage?.pending() || (dirty && (!!record || JSON.stringify(draft) !== JSON.stringify(entry.initial)));
	}
	const live = $derived(index.published.find((p) => p.id === record?.currentVersionId && !record?.blocked));
	const assign = $derived(
		scope === 'physio' && workspace.session.can('physio.read') && workspace.session.can('physio.media.assign'),
	);
	const sell = $derived(workspace.session.can(mediaPermission(scope, 'sell')));
	async function act(fn: () => Promise<void>) {
		if (busy || stage?.pending()) return;
		busy = true;
		error = '';
		try {
			await fn();
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	function save(event: SubmitEvent) {
		event.preventDefault();
		void act(async () => {
			const result = editorialDetails.safeParse($state.snapshot(draft));
			if (!result.success) {
				error = workspace.t('error.validation');
				return;
			}
			await done(await workspace.mediaEditorial.save(scope, kind, id, record?.revision ?? 0, result.data));
		});
	}
</script>

<div class="grid min-w-0 grid-cols-1 gap-3">
	{#if !creating}<div class="flex flex-wrap items-center gap-2">
			{#if scope === 'physio'}<Button
					variant="outline"
					size="sm"
					disabled={busy}
					aria-pressed={panel === 'preview'}
					onclick={() => (panel = panel === 'preview' ? null : 'preview')}
				>
					<Eye />{workspace.t(panel === 'preview' ? 'ui.ws.studio.back' : 'ui.ws.studio.view')}
				</Button>{/if}
			{#if panel !== 'preview'}
				{#if assign}<Button
						size="sm"
						variant={panel === 'assignment' ? 'secondary' : 'outline'}
						aria-expanded={panel === 'assignment'}
						onclick={() => (panel = panel === 'assignment' ? null : 'assignment')}
					>
						{workspace.t('ui.ws.studio.assign')}
					</Button>{/if}
				{#if sell}<Button
						size="sm"
						variant={panel === 'offer' ? 'secondary' : 'outline'}
						aria-expanded={panel === 'offer'}
						onclick={() => (panel = panel === 'offer' ? null : 'offer')}
					>
						{workspace.t('ui.ws.studio.offer')}
					</Button>{/if}
			{/if}
		</div>{/if}
	{#if panel === 'preview'}
		<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.ws.studio.preview_note')}</p>
		<EditorialStage
			{entry}
			draft={{
				...draft,
				title: copy.text.title || draft.title,
				instructions: copy.text.instructions || draft.instructions,
			}}
			{videos}
			mode="preview"
		/>
	{:else}
		{#if panel}
			<div class="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
				{#if live && (panel === 'assignment' ? live.draft.personalEligible : live.draft.packageEligible)}
					<p class="text-sm wrap-anywhere"><strong>{live.draft.title}</strong> · {workspace.t('ui.ws.studio.live')}</p>
					{#if panel === 'assignment' && assign}<StudioAssignment
							version={live.id}
						/>{:else if panel === 'offer' && sell}<OfferManager {scope} version={live.id} />{/if}
				{:else}<p class="text-sm">{workspace.t('ui.ws.studio.missing')}</p>{/if}
			</div>
		{/if}
		<form
			class="bg-card grid min-w-0 grid-cols-1 rounded-xl border"
			aria-label={workspace.t('ui.ws.editorial.' + kind)}
			onsubmit={save}
		>
			{#if canEdit}<fieldset class="grid min-w-0" disabled={busy}>
					<legend class="sr-only">{workspace.t('ui.ws.editorial.' + kind)}</legend>
					<EditorialHeading
						{copy}
						{entry}
						published={!!live && !dirty && !index.records.find((r) => r.id === id)?.unpublished}
					/>
					{#if !copy.original && !draft.title.trim()}<p class="text-sm px-4 pb-2 text-destructive">
							{workspace.t('ui.ws.studio.original_required', {
								language:
									new Intl.DisplayNames([workspace.i18n.locale], { type: 'language' }).of(copy.primary) ?? copy.primary,
							})}
						</p>{/if}
					{#if !creating}<div
							class="grid grid-cols-1 min-w-0 items-start gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(21rem,2fr)_minmax(0,3fr)]"
						>
							<div id="{uid}-options" class="grid min-w-0 grid-cols-1 gap-4">
								{#if kind === 'playlist'}
									<ToggleChoice
										choice={{
											id: uid + '-tab',
											label: workspace.t('ui.ws.editorial.playlist'),
											look: 'segmented',
											quiet: true,
											options: [
												{ value: 'queue', label: workspace.t('ui.ws.studio.queue') },
												{ value: 'access', label: workspace.t('ui.ws.editorial.access') },
											],
										}}
										value={access ? 'access' : 'queue'}
										onchange={(v) => (access = v === 'access')}
									/>
								{/if}
								{#if kind === 'playlist' && !access}<div>
										<EditorialEntries jump={(i) => stage?.jump(i)} bind:entries={draft.entries} {videos} />
									</div>{:else}
									<div class="grid min-w-0 gap-4">
										<EditorialAccess bind:draft trailers={trailerOptions} />

										<EditorialPreview {draft} {index} {kind} blocked={record?.blocked ?? false} />
									</div>{/if}
							</div>
							<div class="grid min-w-0 grid-cols-1 gap-3">
								<EditorialStage
									bind:this={stage}
									{entry}
									bind:draft
									{videos}
									mode="edit"
								/>{#key copy.locale}<EditorialMetadata {entry} {copy} bind:draft {index} />{/key}
							</div>
						</div>
					{/if}
				</fieldset>{:else}<div class="grid min-w-0 gap-4 p-3 sm:p-4">
					<EditorialStage {entry} {draft} {videos} mode="read" /><EditorialValues {scope} {kind} {draft} {index} />
					<EditorialPreview {draft} {index} {kind} blocked={record?.blocked ?? false} />
				</div>{/if}
			<div
				{@attach actionBar}
				class="bg-card sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 md:bottom-0 flex min-w-0 flex-wrap items-center gap-2 rounded-b-xl border-t px-3 py-3 sm:px-4"
			>
				{#if error}<p class="text-destructive min-w-0 text-xs" role="alert">{error}</p>{/if}
				<p class="text-muted-foreground flex min-w-0 items-center gap-2 text-xs" role="status">
					{#if error}{:else if dirty && canEdit}<span class="bg-warning size-1.5 rounded-full" aria-hidden="true"
						></span>
						{workspace.t('ui.ws.editorial.unsaved')}
					{:else if notice}<span class="bg-success size-1.5 rounded-full" aria-hidden="true"></span>{notice}
					{:else}{workspace.t('ui.ws.editorial.ready')}{/if}
				</p>
				<div class="ms-auto flex flex-wrap justify-end gap-2">
					{#if record && canPublish && !dirty}
						{#if record.blocked}
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={busy}
								onclick={() =>
									act(async () => {
										if (record)
											await done(await workspace.mediaEditorial.block(scope, kind, id, record.revision, false));
									})}
							>
								{workspace.t('ui.ws.editorial.unblock')}
							</Button>
						{:else if record.currentVersionId}
							<EditorialBlock {entry} disabled={busy} {done} />
						{/if}{/if}
					{#if canEdit && dirty}<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={busy}
							onclick={() => {
								draft = structuredClone($state.snapshot(record?.draft ?? entry.initial));
								copy.locale = copy.primary;
							}}
						>
							{workspace.t('ui.ws.editorial.discard')}
						</Button>{/if}
					{#if canEdit}<Button
							type="submit"
							size="sm"
							variant={record && !dirty ? 'outline' : 'default'}
							disabled={busy || !dirty || !draft.title.trim()}
						>
							{workspace.t('ui.save')}
						</Button>{/if}
					{#if record && canPublish && !dirty}<Button
							type="button"
							size="sm"
							disabled={busy || record.blocked || (kind === 'playlist' && !draft.entries.length)}
							onclick={() =>
								act(async () => {
									if (record) await done(await workspace.mediaEditorial.publish(scope, kind, id, record.revision));
								})}
						>
							{workspace.t('ui.ws.editorial.publish')}
						</Button>{/if}
				</div>
			</div>
		</form>
	{/if}
</div>
