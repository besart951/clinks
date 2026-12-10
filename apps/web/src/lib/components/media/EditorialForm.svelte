<script lang="ts">
	import { actionBar } from '@clinks/ui/kit/action-bar';
	import { href } from '#lib/navigation';
	import { untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import Globe from '@lucide/svelte/icons/globe';
	import X from '@lucide/svelte/icons/x';
	import { languageOptions } from '#lib/features/media/languages';
	import { Badge } from '@clinks/ui/components/ui/badge';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import Chip from '#lib/components/common/Chip.svelte';
	import InlineTitle from '#lib/components/common/InlineTitle.svelte';
	import PillSelect from '#lib/components/common/PillSelect.svelte';
	import PropertyChips from '#lib/components/common/PropertyChips.svelte';
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { mediaProfiles, mediaPermission, type MediaScope } from '@clinks/domain/media';
	import { fieldMode } from '@clinks/domain/field-mode';
	import {
		editorialDetails,
		type EditorialDetails,
		type EditorialKind,
		type EditorialIndex,
		type EditorialRecord,
	} from '@clinks/contracts/media-editorial';
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import EditorialEntries from './EditorialEntries.svelte';
	import EditorialPreview from './EditorialPreview.svelte';
	import EditorialValues from './EditorialValues.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	let {
		scope,
		kind,
		id,
		initial,
		index,
		record,
		notice = '',
		done,
	}: {
		scope: MediaScope;
		kind: EditorialKind;
		id: string;
		initial: EditorialDetails;
		index: EditorialIndex;
		record: EditorialRecord | null;
		/** Shown in the footer while nothing has changed since (for example «Fassung gespeichert»). */
		notice?: string;
		done: (record: EditorialRecord) => Promise<void>;
	} = $props();
	const workspace = useWorkspace();
	let draft = $state<EditorialDetails>(untrack(() => structuredClone($state.snapshot(initial))));
	let error = $state(''),
		busy = $state(false),
		affected = $state<Awaited<ReturnType<typeof workspace.mediaEditorial.affected>> | null>(null);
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
	const languages = $derived(languageOptions(workspace.i18n.locale, draft.language));
	const properties = $derived(
		mediaProfiles[scope].fields.map((field) => ({
			key: field,
			label: workspace.t(fieldLabel(field)),
			value: draft.fields[field],
		})),
	);
	const summary = $derived(
		!draft.publicListing ? 'summary_hidden' : draft.freePlayback ? 'summary_free' : 'summary_listed',
	);
	async function act(fn: () => Promise<void>) {
		if (busy) return;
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

<form class="bg-card grid min-w-0 rounded-xl border" onsubmit={save}>
	{#if canEdit}<fieldset class="grid min-w-0" disabled={busy}>
			<div class="grid min-w-0 gap-3 border-b p-5 sm:p-6">
				<div class="text-muted-foreground flex min-w-0 flex-wrap items-center gap-1.5 ps-1.5 text-xs">
					<span class="font-medium">{workspace.t('ui.ws.editorial.' + kind)}</span>
					{#if record?.blocked}<Badge variant="destructive">{workspace.t('ui.ws.editorial.blocked')}</Badge>
					{:else}<span aria-hidden="true">·</span>
						{#if record?.currentVersionId}<span class="bg-success size-1.5 rounded-full" aria-hidden="true"></span>{/if}
						{workspace.t(
							record?.currentVersionId ? 'ui.ws.editorial.published_state' : 'ui.ws.editorial.draft_state',
						)}{/if}
				</div>
				<div class="flex min-w-0 flex-wrap items-center gap-2">
					<div class="min-w-0 flex-1 basis-56">
						<InlineTitle
							bind:value={draft.title}
							label={workspace.t('ui.ws.editorial.title')}
							placeholder={workspace.t('ui.ws.editorial.title_placeholder')}
							required
							maxlength={240}
						/>
					</div>
					<PillSelect
						label={workspace.t('ui.ws.editorial.language')}
						icon={Globe}
						value={draft.language}
						options={languages}
						disabled={busy}
						onchange={(language) => (draft.language = language)}
					/>
				</div>
				<label for="{uid}-instructions" class="sr-only">{workspace.t('ui.ws.editorial.instructions')}</label>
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
						disabled={busy}
						onchange={(key, value) => (draft.fields = { ...draft.fields, [key]: value })}
					/>
					{#if index.categories.length}<div class="grid min-w-0">
							<div class="flex min-w-0 flex-wrap items-center gap-1.5">
								{#each draft.categories as cid (cid)}
									{@const name = index.categories.find((c) => c.id === cid)?.name ?? ''}
									<Chip
										removeLabel={workspace.t('ui.ws.editorial.chip_remove', { label: name })}
										onremove={() => (draft.categories = draft.categories.filter((i) => i !== cid))}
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
								class="text-muted-foreground hover:text-foreground w-fit cursor-pointer list-none text-xs font-medium [&::-webkit-details-marker]:hidden"
							>
								+ {workspace.t('ui.ws.editorial.captions')}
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
			{#if kind === 'playlist'}<div class="border-b p-5 sm:p-6">
					<EditorialEntries bind:entries={draft.entries} {videos} />
				</div>{/if}
			<div class="grid min-w-0 gap-4 p-5 sm:p-6">
				<section class="grid min-w-0 gap-3" aria-labelledby="{uid}-access">
					<div class="flex min-w-0 flex-wrap items-center gap-2">
						<h3 id="{uid}-access" class="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
							{workspace.t('ui.ws.editorial.access')}
						</h3>
						<span class="ms-auto text-xs {draft.publicListing ? 'text-success font-medium' : 'text-muted-foreground'}">
							{workspace.t('ui.ws.editorial.' + summary)}
						</span>
					</div>
					<div class="grid min-w-0 divide-y rounded-xl border">
						<div class="px-3 py-1">
							<SwitchRow
								bind:checked={draft.publicListing}
								label={workspace.t('ui.ws.editorial.public_listing')}
								help={workspace.t('ui.ws.editorial.public_listing_hint')}
							>
								<SwitchRow
									bind:checked={draft.freePlayback}
									label={workspace.t('ui.ws.editorial.free_playback')}
									help={workspace.t('ui.ws.editorial.free_playback_hint')}
								/>
								{#if !draft.freePlayback}<div class="flex min-w-0 items-center gap-1 pe-3">
										<div class="min-w-0 flex-1">
											<SearchPicker
												label={workspace.t('ui.ws.editorial.trailer')}
												placeholder={workspace.t('ui.ws.editorial.trailer')}
												value={draft.trailerVersionId ?? ''}
												options={trailerOptions}
												onchange={(v) => {
													draft.trailerVersionId = v;
												}}
											/>
										</div>
										{#if draft.trailerVersionId}<Button
												type="button"
												variant="ghost"
												size="icon"
												aria-label={workspace.t('ui.ws.editorial.remove_trailer')}
												onclick={() => {
													draft.trailerVersionId = null;
												}}
											>
												<X />
											</Button>{/if}
									</div>{/if}
							</SwitchRow>
						</div>
						<div class="px-3 py-1">
							<SwitchRow
								bind:checked={draft.personalEligible}
								label={workspace.t('ui.ws.editorial.personal_eligible')}
								help={workspace.t('ui.ws.editorial.personal_eligible_hint')}
							/>
						</div>
						<div class="px-3 py-1">
							<SwitchRow
								bind:checked={draft.packageEligible}
								label={workspace.t('ui.ws.editorial.package_eligible')}
								help={workspace.t('ui.ws.editorial.package_eligible_hint')}
							/>
						</div>
					</div>
				</section>

				<EditorialPreview {draft} {index} {kind} blocked={record?.blocked ?? false} />
			</div>
		</fieldset>{:else}<div class="grid min-w-0 gap-4 p-5 sm:p-6">
			<EditorialValues {scope} {kind} {draft} {index} />
			<EditorialPreview {draft} {index} {kind} blocked={record?.blocked ?? false} />
		</div>{/if}
	{#if record && affected !== null && !record.blocked}<div
			class="border-destructive/30 bg-destructive/5 mx-5 mb-5 grid gap-2 rounded-xl border p-3 text-sm sm:mx-6"
			role="group"
			aria-label={workspace.t('ui.ws.editorial.confirm_block')}
		>
			<p>{workspace.t('ui.ws.editorial.affected', { count: affected.count })}</p>
			{#each affected.links as l (l.planId)}<a
					class="underline"
					href={href('/' + (scope === 'physio' ? 'physio' : 'team') + '/' + l.recipientId + '?mediaPlan=' + l.planId)}
				>
					{workspace.t('ui.ws.media_plan.open_plan', {
						number: l.planId.slice(-8),
						date: workspace.i18n.date(l.through),
					})}
				</a>{/each}
			<p>{workspace.t('ui.ws.offers.withdrawal', { offers: affected.offers, paid: affected.paid })}</p>
			<div class="flex flex-wrap gap-2">
				<Button
					type="button"
					variant="destructive"
					size="sm"
					disabled={busy}
					onclick={() =>
						act(async () => {
							if (record) await done(await workspace.mediaEditorial.block(scope, kind, id, record.revision, true));
						})}
				>
					{workspace.t('ui.ws.editorial.confirm_block')}
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => {
						affected = null;
					}}
				>
					{workspace.t('ui.ws.cancel')}
				</Button>
			</div>
		</div>{/if}
	<div
		{@attach actionBar}
		class="bg-card sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 md:bottom-0 flex min-w-0 flex-wrap items-center gap-2 rounded-b-xl border-t px-5 py-3.5 sm:px-6"
	>
		{#if error}<p class="text-destructive min-w-0 text-xs" role="alert">{error}</p>{/if}
		<p class="text-muted-foreground flex min-w-0 items-center gap-2 text-xs" role="status">
			{#if error}{:else if dirty && canEdit}<span class="bg-warning size-1.5 rounded-full" aria-hidden="true"></span>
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
								if (record) await done(await workspace.mediaEditorial.block(scope, kind, id, record.revision, false));
							})}
					>
						{workspace.t('ui.ws.editorial.unblock')}
					</Button>
				{:else if record.currentVersionId}
					<Button
						type="button"
						variant="ghost"
						size="sm"
						class="text-destructive hover:text-destructive"
						disabled={busy || dirty}
						onclick={() =>
							act(async () => {
								affected = await workspace.mediaEditorial.affected(scope, kind, id);
							})}
					>
						{workspace.t('ui.ws.editorial.block')}
					</Button>
				{/if}{/if}
			{#if canEdit && dirty && record}<Button
					type="button"
					variant="ghost"
					size="sm"
					disabled={busy}
					onclick={() => (draft = structuredClone($state.snapshot(record?.draft ?? initial)))}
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
