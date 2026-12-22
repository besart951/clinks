<script lang="ts">
	import EditorialStage from './EditorialStage.svelte';
	import StudioAssignment from './StudioAssignment.svelte';
	import OfferManager from './OfferManager.svelte';
	import Eye from '@lucide/svelte/icons/eye';

	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	import { actionBar } from '@clinks/ui/kit/action-bar';
	import EditorialBlock from './EditorialBlock.svelte';
	import { untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';

	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Chip from '#lib/components/common/Chip.svelte';

	import PropertyChips from '#lib/components/common/PropertyChips.svelte';
	import { mediaProfiles, mediaPermission } from '@clinks/domain/media';
	import { fieldMode } from '@clinks/domain/field-mode';
	import {
		editorialDetails,
		type EditorialDetails,
		type EditorialIndex,
		type EditorialRecord,
	} from '@clinks/contracts/media-editorial';
	import type { EditorialEntry } from '#lib/features/media/editorial-entry';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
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
	const fieldLabel = (name: string) => 'ui.ws.editorial.' + name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
	const uid = $props.id();

	const properties = $derived(
		mediaProfiles[scope].fields.map((field) => ({
			key: field,
			label: workspace.t(fieldLabel(field)),
			value: draft.fields[field],
		})),
	);
	let access = $state(false);
	let panel = $state<'preview' | 'assignment' | 'offer' | null>(null);
	let stage = $state<EditorialStage>();
	export function previewing() {
		return panel === 'preview';
	}
	export function draftCard(): EditorialIndex['records'][number] | null {
		if (!dirty) return null;
		const { cover, publicListing, freePlayback, personalEligible, packageEligible } = draft;
		return {
			id,
			kind,
			title: draft.title || workspace.t('ui.ws.editorial.title_placeholder'),
			cover,
			publicListing,
			freePlayback,
			personalEligible,
			packageEligible,
			unpublished: true,
			count: draft.entries.length,
			revision: record?.revision ?? 0,
			currentVersionId: null,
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
	<div class="flex flex-wrap items-center gap-2">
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
	</div>
	{#if panel === 'preview'}
		<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.ws.studio.preview_note')}</p>
		<EditorialStage {entry} {draft} {videos} mode="preview" />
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
					<EditorialHeading
						{kind}
						bind:draft
						{record}
						published={!!live && !dirty && !index.records.find((r) => r.id === id)?.unpublished}
					/>
					<div
						class="grid grid-cols-1 min-w-0 items-start gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,3fr)_minmax(21rem,2fr)]"
					>
						<div class="grid min-w-0 grid-cols-1 gap-3">
							<EditorialStage bind:this={stage} {entry} bind:draft {videos} mode="edit" /><label
								for="{uid}-instructions"
								class="sr-only"
							>
								{workspace.t('ui.ws.editorial.instructions')}
							</label>
							<!-- field-sizing: the text box grows with the instructions instead of scrolling in a fixed frame. -->
							<Textarea
								id="{uid}-instructions"
								bind:value={draft.instructions}
								maxlength={5000}
								placeholder={workspace.t('ui.ws.editorial.instructions_placeholder')}
								class="hover:border-input text-muted-foreground focus-visible:text-foreground max-h-[16lh] min-h-[2lh] w-full resize-none border-transparent bg-transparent px-1.5 py-1 leading-relaxed shadow-none dark:bg-transparent"
							/>

							<div class="grid min-w-0 gap-3 border-t pt-3">
								<PropertyChips
									items={properties}
									onchange={(key, value) => (draft.fields = { ...draft.fields, [key]: value })}
								/>
								{#if index.categories.length}<div class="grid min-w-0">
										<div class="flex min-w-0 flex-wrap items-center gap-1.5">
											{#each draft.categories as cid (cid)}
												{@const name = index.categories.find((c) => c.id === cid)?.name ?? ''}
												<Chip
													remove={{
														label: workspace.t('ui.ws.editorial.chip_remove', { label: name }),
														run: () => (draft.categories = draft.categories.filter((i) => i !== cid)),
													}}
												>
													{name}
												</Chip>
											{/each}
											<SearchPicker
												value=""
												size="sm"
												class="w-auto max-w-full rounded-full border-dashed"
												label={workspace.t('ui.ws.media.categories')}
												placeholder={workspace.t('ui.ws.editorial.add_category')}
												options={index.categories
													.filter((c) => !c.archived && !draft.categories.includes(c.id))
													.map((c) => ({ value: c.id, label: c.name }))}
												onchange={(cid) => {
													draft.categories = [...draft.categories, cid];
												}}
											/>
										</div>
									</div>{/if}
								{#if kind === 'video'}<details class="group min-w-0">
										<summary
											class="text-muted-foreground hover:text-foreground flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 rounded-md text-xs font-medium [&::-webkit-details-marker]:hidden"
										>
											<ChevronRight aria-hidden="true" class="size-4 shrink-0 group-open:rotate-90" />
											{workspace.t('ui.ws.editorial.captions')}
										</summary>
										<label for="{uid}-captions" class="sr-only">{workspace.t('ui.ws.editorial.captions')}</label>
										<Textarea
											id="{uid}-captions"
											class="mt-2 max-h-[14lh] font-mono text-xs"
											bind:value={draft.captions}
											maxlength={125000}
											placeholder="WEBVTT"
										/>
									</details>{/if}
							</div>
						</div>
						<div class="grid min-w-0 grid-cols-1 gap-4">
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
					</div>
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
					{#if record && canPublish}
						{#if record.blocked}
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={busy || dirty}
								onclick={() =>
									act(async () => {
										if (record)
											await done(await workspace.mediaEditorial.block(scope, kind, id, record.revision, false));
									})}
							>
								{workspace.t('ui.ws.editorial.unblock')}
							</Button>
						{:else if record.currentVersionId}
							<EditorialBlock {entry} disabled={busy || dirty} {done} />
						{/if}{/if}
					{#if canEdit && dirty}<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={busy}
							onclick={() => (draft = structuredClone($state.snapshot(record?.draft ?? entry.initial)))}
						>
							{workspace.t('ui.ws.editorial.discard')}
						</Button>{/if}
					{#if canEdit}<Button
							type="submit"
							size="sm"
							variant={record && !dirty ? 'outline' : 'default'}
							disabled={busy || !dirty}
						>
							{workspace.t('ui.save')}
						</Button>{/if}
					{#if record && canPublish}<Button
							type="button"
							size="sm"
							disabled={busy || dirty || record.blocked}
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
