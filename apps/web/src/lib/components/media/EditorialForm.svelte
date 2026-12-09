<script lang="ts">
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { href } from '#lib/navigation';
	import { untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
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
		done,
	}: {
		scope: MediaScope;
		kind: EditorialKind;
		id: string;
		initial: EditorialDetails;
		index: EditorialIndex;
		record: EditorialRecord | null;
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
	const flags = ['publicListing', 'freePlayback', 'personalEligible', 'packageEligible'] as const;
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

<form class="grid min-w-0 gap-4" onsubmit={save}>
	{#if canEdit}<fieldset class="grid min-w-0 gap-3" disabled={busy}>
			<label class="grid gap-1 text-sm">
				{workspace.t('ui.ws.editorial.title')}<Input bind:value={draft.title} required maxlength={240} />
			</label>
			<label class="grid gap-1 text-sm">
				{workspace.t('ui.ws.editorial.language')}<Input
					bind:value={draft.language}
					required
					minlength={2}
					maxlength={35}
				/>
			</label>
			<label class="grid gap-1 text-sm">
				{workspace.t('ui.ws.editorial.instructions')}<Textarea bind:value={draft.instructions} maxlength={5000} />
			</label>
			{#if kind === 'video'}<label class="grid gap-1 text-sm">
					{workspace.t('ui.ws.editorial.captions')}<Textarea
						bind:value={draft.captions}
						maxlength={125000}
						placeholder="WEBVTT"
					/>
				</label>{/if}
			{#each mediaProfiles[scope].fields as field (field)}<label class="grid gap-1 text-sm">
					{workspace.t(fieldLabel(field))}<Input bind:value={draft.fields[field]} maxlength={240} />
				</label>{/each}
			{#if index.categories.length}
				<fieldset class="grid min-w-0 gap-2">
					<legend>{workspace.t('ui.ws.media.categories')}</legend>
					{#each draft.categories as cid (cid)}
						<div class="flex min-w-0 items-center justify-between gap-2">
							<span class="min-w-0 break-words">{index.categories.find((c) => c.id === cid)?.name}</span>
							<Button
								type="button"
								variant="ghost"
								onclick={() => {
									draft.categories = draft.categories.filter((i) => i !== cid);
								}}
							>
								{workspace.t('ui.ws.editorial.remove')}
							</Button>
						</div>
					{/each}
					<SearchPicker
						value=""
						label={workspace.t('ui.ws.media.categories')}
						placeholder={workspace.t('ui.ws.editorial.add_category')}
						options={index.categories
							.filter((c) => !c.archived && !draft.categories.includes(c.id))
							.map((c) => ({ value: c.id, label: c.name }))}
						onchange={(cid) => {
							draft.categories = [...draft.categories, cid];
						}}
					/>
				</fieldset>{/if}
			{#if kind === 'playlist'}<EditorialEntries bind:entries={draft.entries} {videos} />{/if}
			<fieldset class="grid min-w-0 gap-2">
				<legend class="mb-1 font-medium">{workspace.t('ui.ws.editorial.access')}</legend>
				<div class="grid divide-y rounded-lg border">
					{#each flags as flag (flag)}<div class="px-3 py-1">
							<SwitchRow label={workspace.t(fieldLabel(flag))} bind:checked={draft[flag]} />
						</div>{/each}
				</div>
				<SearchPicker
					label={workspace.t('ui.ws.editorial.trailer')}
					placeholder={workspace.t('ui.ws.editorial.trailer')}
					value={draft.trailerVersionId ?? ''}
					options={trailerOptions}
					onchange={(v) => {
						draft.trailerVersionId = v;
					}}
				/>
				{#if draft.trailerVersionId}<Button
						type="button"
						variant="ghost"
						onclick={() => {
							draft.trailerVersionId = null;
						}}
					>
						{workspace.t('ui.ws.editorial.remove_trailer')}
					</Button>{/if}
			</fieldset>
		</fieldset>{:else}<EditorialValues {scope} {kind} {draft} {index} />{/if}
	<EditorialPreview {draft} {index} {kind} blocked={record?.blocked ?? false} />
	{#if error}<p role="alert">{error}</p>{/if}
	<div class="flex flex-wrap gap-2">
		{#if canEdit}<Button type="submit" disabled={busy || !dirty}>{workspace.t('ui.save')}</Button>{/if}
		{#if record && canPublish}
			<Button
				type="button"
				variant="outline"
				disabled={busy || dirty || record.blocked}
				onclick={() =>
					act(async () => {
						if (record) await done(await workspace.mediaEditorial.publish(scope, kind, id, record.revision));
					})}
			>
				{workspace.t('ui.ws.editorial.publish')}
			</Button>
			{#if record.blocked}
				<Button
					type="button"
					variant="outline"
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
					variant="outline"
					disabled={busy || dirty}
					onclick={() =>
						act(async () => {
							affected = await workspace.mediaEditorial.affected(scope, kind, id);
						})}
				>
					{workspace.t('ui.ws.editorial.block')}
				</Button>
			{/if}{/if}
	</div>
	{#if record && affected !== null && !record.blocked}<div
			class="grid gap-2 rounded-lg border p-3"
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
					variant="outline"
					onclick={() => {
						affected = null;
					}}
				>
					{workspace.t('ui.ws.cancel')}
				</Button>
			</div>
		</div>{/if}
</form>
