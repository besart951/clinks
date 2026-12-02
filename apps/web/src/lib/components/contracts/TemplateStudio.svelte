<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import * as D from '@clinks/ui/components/ui/dialog';
	import type { ContractScope, ContractFieldType } from '@clinks/domain/contracts';
	import { contractFieldTypes } from '@clinks/domain/contracts';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Studio } from '#lib/features/contracts/studio.svelte';
	import { scopeLabel, contractAreas } from '#lib/features/contracts/access';
	import type { TemplateDetail } from '#lib/data/contracts/repositories';
	import RichDocument from './RichDocument.svelte';
	import StudioFields from './StudioFields.svelte';
	import FileDrop from './FileDrop.svelte';
	import PdfSurface from './PdfSurface.svelte';
	import OverlayField from './OverlayField.svelte';
	import PdfPreview from '../documents/PdfPreview.svelte';
	let {
		scope,
		original,
		duplicate = false,
		done,
	}: { scope: ContractScope; original?: TemplateDetail; duplicate?: boolean; done: () => void } = $props();
	const ws = useWorkspace(),
		studio = untrack(() => new Studio(ws, scope, original, duplicate));
	let editor = $state<RichDocument>();
	let showSample = $state(false),
		preview = $state(false),
		index = $state(0);
	const areas = $derived(contractAreas(ws.session, 'write'));
	onMount(() => {
		if (duplicate && original) studio.meta.title = ws.t('ui.ws.contract.duplicate_title', { title: original.title });
		void studio.loadBase(original);
	});
	function add(kind: ContractFieldType, role: string, x = 10, y = 12) {
		const overlay = studio.meta.kind === 'pdf_overlay';
		const f = studio.add(kind, role, overlay ? { page: index, x, y } : undefined);
		if (!overlay) editor?.insertField(f.id);
	}
	function remove(id: string) {
		editor?.removeField(id);
		studio.version.fields = studio.version.fields.filter((f) => f.id !== id);
		studio.selected = '';
	}
	function drop(raw: string, page: number, x: number, y: number) {
		const [kind, role] = raw.split('|');
		if (
			page === index &&
			contractFieldTypes.some((k) => k === kind) &&
			studio.version.signerRoles.some((r) => r.key === role)
		)
			add(kind as ContractFieldType, role, x, y);
	}
	const caption = (id: string) => {
		const f = studio.version.fields.find((f) => f.id === id);
		return f
			? '✎ ' + f.label + ' · ' + (studio.version.signerRoles.find((r) => r.key === f.roleKey)?.label ?? '')
			: ws.t('ui.ws.contract.field');
	};
	const tone = (id: string) =>
		studio.version.signerRoles.findIndex((r) => r.key === studio.version.fields.find((f) => f.id === id)?.roleKey) % 4;
	function layout(key: string, value: unknown) {
		const d = studio.version.documentJson;
		if (d) d.attrs = { ...d.attrs, [key]: value };
	}
	function setKind(kind: 'editor' | 'pdf_overlay') {
		studio.meta.kind = kind;
		studio.version.fields = studio.version.fields.map((f, i) => ({
			...f,
			overlay:
				kind === 'pdf_overlay'
					? { pageIndex: 0, xPct: 8, yPct: Math.min(85, 10 + i * 8), widthPct: 30, heightPct: 7 }
					: undefined,
		}));
	}
</script>

<form
	class="grid min-w-0 gap-4"
	onsubmit={async (e) => {
		e.preventDefault();
		if (await studio.save()) done();
	}}
>
	<div class="grid min-w-0 gap-4" inert={studio.uncertain || studio.busy}>
		<div class="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto_auto]">
			<label class="grid gap-1 text-sm">
				{ws.t('ui.ws.contract.template_title')}<Input
					class="min-h-11"
					required
					bind:value={studio.meta.title}
					maxlength={160}
				/>
			</label>
			<label class="grid gap-1 text-sm">
				{ws.t('ui.ws.contract.scope')}<select
					class="min-h-11 rounded border bg-background px-2"
					disabled={!!studio.savedId}
					bind:value={studio.meta.scope}
				>
					{#each areas as a (a)}<option value={a}>{ws.t(scopeLabel(a))}</option>{/each}
				</select>
			</label>
			<label class="grid gap-1 text-sm">
				{ws.t('ui.ws.contract.format_kind')}<select
					class="min-h-11 rounded border bg-background px-2"
					disabled={!!studio.savedId}
					value={studio.meta.kind}
					onchange={(e) => setKind(e.currentTarget.value as 'editor' | 'pdf_overlay')}
				>
					<option value="editor">{ws.t('ui.ws.contract.kind_editor')}</option><option value="pdf_overlay">
						{ws.t('ui.ws.contract.kind_pdf_overlay')}
					</option>
				</select>
			</label>
		</div>
		<details class="rounded-lg border p-3">
			<summary class="min-h-11 cursor-pointer py-2 font-medium">{ws.t('ui.ws.contract.settings')}</summary>
			<div class="grid gap-3 sm:grid-cols-2">
				<label class="grid gap-1">
					{ws.t('ui.ws.contract.order')}<select
						class="min-h-11 rounded border bg-background px-2"
						bind:value={studio.meta.signingOrder}
					>
						<option value="parallel">{ws.t('ui.ws.contract.parallel')}</option><option value="sequential">
							{ws.t('ui.ws.contract.sequential')}
						</option>
					</select>
				</label>
				<label>
					{ws.t('ui.ws.contract.expiry')}<Input
						class="min-h-11"
						type="number"
						min={1}
						max={720}
						bind:value={studio.meta.defaultExpiryHours}
					/>
				</label>
				<label class="grid gap-1">
					{ws.t('ui.ws.contract.locale')}<select
						class="min-h-11 rounded border bg-background px-2"
						bind:value={studio.meta.locale}
					>
						<option value="de-CH">Deutsch (Schweiz)</option><option value="en-US">English</option>
					</select>
				</label>
				<label class="flex min-h-11 items-center gap-2">
					<input type="checkbox" bind:checked={studio.meta.requireOtp} />{ws.t('ui.ws.contract.otp')}
				</label>
				<label class="flex min-h-11 items-center gap-2">
					<input type="checkbox" bind:checked={studio.meta.allowRecipientDecline} />{ws.t(
						'ui.ws.contract.decline_allowed',
					)}
				</label>
				{#if studio.meta.kind === 'editor'}
					<label>
						{ws.t('ui.ws.contract.margin')}<Input
							class="min-h-11"
							type="number"
							min={18}
							max={140}
							value={Number(studio.version.documentJson?.attrs?.margin ?? 48)}
							onchange={(e) => layout('margin', e.currentTarget.valueAsNumber)}
						/>
					</label>
					<label class="flex min-h-11 items-center gap-2">
						<input
							type="checkbox"
							checked={studio.version.documentJson?.attrs?.showLogo === true}
							onchange={(e) => layout('showLogo', e.currentTarget.checked)}
						/>{ws.t('ui.ws.contract.logo')}
					</label>
					<label>
						{ws.t('ui.ws.contract.header')}<Input
							class="min-h-11"
							value={String(studio.version.documentJson?.attrs?.header ?? '')}
							onchange={(e) => layout('header', e.currentTarget.value)}
						/>
					</label>
					<label class="flex min-h-11 items-center gap-2">
						<input
							type="checkbox"
							checked={studio.version.documentJson?.attrs?.footer !== false}
							onchange={(e) => layout('footer', e.currentTarget.checked)}
						/>{ws.t('ui.ws.contract.footer')}
					</label>{/if}
			</div>
		</details>
		<div class="grid min-w-0 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_19rem]">
			<div class="grid min-w-0 gap-2">
				{#if studio.meta.kind === 'editor'}
					<FileDrop
						label={ws.t('ui.ws.contract.word')}
						accept=".docx"
						disabled={studio.busy}
						choose={(f) => void studio.importWord(f)}
					/>
					{#each studio.warnings as w (w)}<p class="rounded border p-2 text-sm" role="status">{ws.t(w)}</p>{/each}
					<Button
						type="button"
						class="min-h-11 justify-self-start"
						variant="ghost"
						aria-pressed={showSample}
						onclick={() => (showSample = !showSample)}
					>
						{ws.t(showSample ? 'ui.ws.contract.original' : 'ui.ws.contract.sample')}
					</Button>
					{#key [studio.epoch, showSample].join('-')}{#if showSample}<RichDocument
								document={studio.sample()}
								editable={false}
								fieldCaption={caption}
								fieldTone={tone}
								logoUrl={ws.session.tenant?.logoDataUrl}
							/>{:else if studio.version.documentJson}<RichDocument
								bind:this={editor}
								document={studio.version.documentJson}
								onchange={(d) => (studio.version.documentJson = d)}
								fieldCaption={caption}
								fieldTone={tone}
								logoUrl={ws.session.tenant?.logoDataUrl}
								chooseField={(id) => (studio.selected = id)}
							/>{/if}{/key}
				{:else}
					<FileDrop
						label={ws.t('ui.ws.contract.base')}
						accept="application/pdf,.pdf"
						choose={(f) => void studio.choosePdf(f)}
					/>
					{#if studio.file}{#key studio.file}<PdfSurface
								file={studio.file}
								thumbnails
								bind:pageIndex={index}
								ondropfield={drop}
							>
								{#snippet layer(page)}
									{#each studio.version.fields.filter((f) => f.overlay?.pageIndex === page) as f (f.id)}<OverlayField
											field={f}
											role={studio.version.signerRoles.find((r) => r.key === f.roleKey)?.label ?? ''}
											change={(b) => (f.overlay = b)}
											select={() => (studio.selected = f.id)}
										/>{/each}{/snippet}
							</PdfSurface>{/key}
						<p class="text-xs text-muted-foreground">{ws.t('ui.ws.contract.move_hint')}</p>{/if}
				{/if}
			</div>
			<div class="grid min-w-0 gap-2"><StudioFields {studio} {add} {remove} refresh={() => editor?.refresh()} /></div>
		</div>
	</div>
	{#if studio.error}<p role="alert" class="text-destructive">{studio.error}</p>{/if}
	<div class="flex flex-wrap gap-2">
		<Button type="submit" class="min-h-11" disabled={studio.busy}>
			{ws.t(studio.uncertain ? 'ui.try_again' : 'ui.save')}
		</Button>
		<Button
			type="button"
			class="min-h-11"
			variant="outline"
			disabled={studio.meta.kind === 'pdf_overlay' && !studio.file}
			onclick={() => (preview = true)}
		>
			{ws.t('ui.ws.pdf.preview')}
		</Button>
		<Button type="button" class="min-h-11" variant="ghost" onclick={done}>{ws.t('ui.ws.cancel')}</Button>
	</div>
</form>
<D.Root bind:open={preview}>
	<D.Content class="min-w-0 sm:max-w-3xl" closeLabel={ws.t('ui.ws.close')}>
		<D.Header>
			<D.Title>{studio.meta.title || ws.t('ui.ws.pdf.preview')}</D.Title><D.Description>
				{ws.t('ui.ws.pdf.preview')}
			</D.Description>
		</D.Header>{#if preview}<PdfPreview load={() => studio.preview()} />{/if}
	</D.Content>
</D.Root>
