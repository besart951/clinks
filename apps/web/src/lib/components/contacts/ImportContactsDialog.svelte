<script lang="ts">
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import Check from '@lucide/svelte/icons/check';
	import { partyFormErrors } from '#lib/data/parties/form';

	import Upload from '@lucide/svelte/icons/upload';
	import * as Dialog from '@clinks/ui/components/ui/dialog';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { normalizeZsr } from '@clinks/domain/formats';
	import { validFacetIdentifier } from '@clinks/domain/party-facets';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { contactsFromCsv, importedName, parseCsv, type ImportedContact } from '#lib/features/contacts/csv';
	import { labelNamed, type LabelCatalog } from '#lib/features/contacts/contact-labels';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		open = $bindable(false),
		catalog,
		onImport,
	}: {
		open: boolean;
		/** The label catalog, to read a «Merkmale» column. */
		catalog: LabelCatalog | null;
		onImport: (drafts: ImportedContact[], asReferrers: boolean) => Promise<boolean>;
	} = $props();
	const workspace = useWorkspace();
	const previewLabel = $props.id();
	const sample =
		'Vorname;Nachname;E-Mail;Telefon;Strasse;PLZ;Ort\nLea;Graf;lea.graf@example.ch;+41 32 555 12 12;Seestrasse 4;2502;Biel/Bienne';
	let text = $state('');
	let busy = $state(false);
	let asReferrers = $state(false);
	const parsed = $derived(
		contactsFromCsv(
			parseCsv(text),
			(name) => labelNamed(catalog, name),
			(id) => {
				const option = catalog?.byId.get(id);
				return option ? catalog?.groups.find((group) => group.id === option.groupId) : undefined;
			},
		),
	);
	const drafts = $derived(parsed.drafts);
	const limit = 20;
	let fileError = $state(false);
	const reviewed = $derived(
		drafts.map((draft, index) => {
			const fields = partyFormErrors(draft, (key) => workspace.t(key));
			const reasons = Object.values(fields);
			if (asReferrers && !validFacetIdentifier.glnNumber((draft.referrer?.glnNumber ?? '').replace(/\s/gu, '')))
				reasons.unshift(workspace.t('error.ws.facet.gln_number'));
			if (asReferrers && !validFacetIdentifier.zsrNumber(normalizeZsr(draft.referrer?.zsrNumber ?? '')))
				reasons.unshift(workspace.t('error.ws.facet.zsr_number'));
			if (!draft.lastName && !draft.organizationName) reasons.unshift(workspace.t('ui.ws.contacts.missing_last_name'));
			return { draft, index, reason: reasons[0] };
		}),
	);
	const valid = $derived(reviewed.filter((row) => !row.reason).map((row) => row.draft));
	const preview = $derived(
		[...reviewed.filter((row) => row.reason), ...reviewed.filter((row) => !row.reason)].slice(0, limit),
	);
	async function readFile(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const file = input.files?.[0];
		if (!file || busy) return;
		busy = true;
		fileError = false;
		try {
			text = await file.text();
		} catch {
			fileError = true;
		} finally {
			busy = false;
			input.value = '';
		}
	}
	async function submit() {
		if (!valid.length || busy || fileError) return;
		busy = true;
		try {
			if (await onImport(valid, asReferrers)) {
				open = false;
				text = '';
				asReferrers = false;
			}
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content closeLabel={workspace.t('ui.ws.close')} class="gap-3 sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title class="flex items-center gap-2">
				<FileSpreadsheet class="size-4 shrink-0" aria-hidden="true" />{workspace.t('ui.ws.contacts.import_title')}
			</Dialog.Title>
			<div class="flex items-center gap-1">
				<Dialog.Description>{workspace.t('ui.ws.contacts.import_hint')}</Dialog.Description>
				<Toggletip label={workspace.t('ui.ws.help.about', { topic: workspace.t('ui.ws.contacts.import_title') })}>
					{workspace.t('ui.ws.contacts.import_text')}
				</Toggletip>
			</div>
		</Dialog.Header>
		<div class="min-w-0 space-y-3">
			<label class="flex items-center gap-2 text-sm">
				<Switch checked={asReferrers} onCheckedChange={(checked) => (asReferrers = checked)} disabled={busy} />
				{workspace.t('ui.ws.referrer.import')}
			</label>
			<div class="flex flex-wrap items-center gap-2">
				<label
					class="border-input hover:bg-muted focus-within:ring-2 focus-within:ring-ring inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm"
				>
					<Upload class="size-4" />{workspace.t('ui.ws.contacts.choose_file')}
					<input type="file" disabled={busy} accept=".csv,text/csv" class="sr-only" onchange={readFile} />
				</label>
				<Button
					variant="ghost"
					size="sm"
					disabled={busy}
					onclick={() => {
						fileError = false;
						text = sample;
					}}
				>
					{workspace.t('ui.ws.contacts.use_sample')}
				</Button>
			</div>
			<Textarea
				rows={4}
				disabled={busy}
				oninput={() => (fileError = false)}
				bind:value={text}
				class="max-h-28 font-mono text-xs sm:max-h-40"
				aria-label={workspace.t('ui.ws.contacts.csv_content')}
				placeholder={sample}
			/>
			{#if fileError}<p role="alert" class="text-destructive text-sm">
					{workspace.t('ui.ws.contacts.file_unreadable')}
				</p>
			{:else if drafts.length > 0}
				<p id={previewLabel} role="status" class="text-sm font-medium">
					{workspace.t('ui.ws.contacts.import_preview', { valid: valid.length, total: drafts.length })}
				</p>
				{#if parsed.unknown.length > 0}
					<p class="text-sm wrap-anywhere text-amber-700 dark:text-amber-400" role="status">
						{workspace.t('ui.ws.contacts.import_unknown_labels', { names: parsed.unknown.join(', ') })}
					</p>
				{/if}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users scroll the preview independently of the dialog.) -->
				<ul
					tabindex="0"
					aria-labelledby={previewLabel}
					class="bg-card focus-visible:outline-ring max-h-48 divide-y overflow-y-auto rounded-[var(--detail-radius)] border text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					{#each preview as row (row.index)}
						<li class="flex items-start gap-2 px-3 py-2">
							{#if row.reason}<CircleAlert class="text-destructive mt-0.5 size-4 shrink-0" aria-hidden="true" />
							{:else}<Check class="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden="true" />{/if}
							<div class="min-w-0 flex-1 wrap-anywhere">
								<div class="flex flex-wrap items-baseline justify-between gap-x-2">
									<span class="font-medium">
										{importedName(row.draft) || workspace.t('ui.ws.contacts.missing_name')}
									</span>
									<span class="text-xs text-muted-foreground">
										{workspace.t('ui.ws.contacts.entry_number', { number: row.index + 1 })}
									</span>
								</div>
								{#if row.draft.email || row.draft.address.city}<p class="text-xs text-muted-foreground">
										{[row.draft.email, row.draft.address.city].filter(Boolean).join(' · ')}
									</p>{/if}
								{#if row.reason}<p class="mt-0.5 text-xs text-destructive">{row.reason}</p>{/if}
							</div>
						</li>
					{/each}
				</ul>
				{#if reviewed.length > limit}<p class="text-muted-foreground text-xs">
						{workspace.t('ui.ws.contacts.preview_limit', { count: limit })}
					</p>{/if}
			{:else if text.trim()}<p role="status" class="text-muted-foreground text-sm">
					{workspace.t('ui.ws.contacts.no_rows')}
				</p>
			{/if}
		</div>
		<Dialog.Footer class="bg-popover sticky -bottom-4 flex-row flex-wrap justify-end gap-2 p-3">
			<Button variant="outline" onclick={() => (open = false)}>{workspace.t('ui.ws.cancel')}</Button>
			<Button disabled={valid.length === 0 || busy || fileError} onclick={submit}>
				{workspace.t('ui.ws.contacts.import_submit', { count: valid.length })}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
