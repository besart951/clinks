<script lang="ts" module>
	/** How a new template starts: from the dialog «Neue Vorlage». */
	export type StudioStart = { kind: 'editor' | 'pdf_overlay'; file?: File };
</script>

<script lang="ts">
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';

	import { onMount, tick, untrack } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import FileDown from '@lucide/svelte/icons/file-down';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '@clinks/ui/components/ui/button';
	import * as D from '@clinks/ui/components/ui/dialog';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import type { ContractScope, ContractFieldType } from '@clinks/domain/contracts';
	import { contractFieldTypes } from '@clinks/domain/contracts';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { Studio, studioTabs, type StudioMode, type StudioTab } from '#lib/features/contracts/studio.svelte';
	import { fieldLabel, scopeLabel } from '#lib/features/contracts/access';
	import { signerToneDots } from '#lib/features/contracts/signer-tones';
	import type { TemplateDetail } from '#lib/data/contracts/repositories';
	import RichDocument from './RichDocument.svelte';
	import FileDrop from './FileDrop.svelte';
	import PdfSurface from './PdfSurface.svelte';
	import OverlayField from './OverlayField.svelte';
	import PdfPreview from '../documents/PdfPreview.svelte';
	import ConfirmDialog, { type ConfirmRequest } from '../common/ConfirmDialog.svelte';
	import StudioSigners from './studio/StudioSigners.svelte';
	import StudioFields from './studio/StudioFields.svelte';
	import StudioSettings from './studio/StudioSettings.svelte';
	import StudioSignatures from './studio/StudioSignatures.svelte';

	let {
		scope,
		original,
		duplicate = false,
		start,
		done,
	}: {
		scope: ContractScope;
		original?: TemplateDetail;
		duplicate?: boolean;
		start?: StudioStart;
		done: () => void;
	} = $props();
	const workspace = useWorkspace(),
		studio = untrack(() => new Studio(workspace, scope, original, duplicate)),
		uid = $props.id();
	let editor = $state<RichDocument>();
	let pdf = $state(false),
		page = $state(0),
		confirm = $state<ConfirmRequest | null>(null);
	/** The bar wraps on narrower screens: what sticks below it starts at its real height. */
	let bar = $state(56);
	const tabLabels = {
		signers: 'ui.ws.contract.tab_signers',
		fields: 'ui.ws.contract.tab_fields',
		layout: 'ui.ws.contract.tab_layout',
	} as const satisfies Record<StudioTab, string>;
	const modes = { edit: 'ui.ws.contract.mode_edit', preview: 'ui.ws.contract.mode_preview' } as const satisfies Record<
		StudioMode,
		string
	>;
	async function showLayout() {
		studio.tab = 'layout';
		await tick();
		const target = document.getElementById(`${uid}-tab-layout`);
		target?.focus({ preventScroll: true });
		target?.scrollIntoView({ block: 'start' });
	}
	const status = $derived(
		studio.busy
			? 'ui.ws.contract.saving'
			: studio.dirty
				? studio.isNew
					? 'ui.ws.contract.not_saved_yet'
					: 'ui.ws.contract.unsaved'
				: 'ui.ws.contract.saved',
	);
	onMount(() => {
		if (duplicate && original)
			studio.meta.title = workspace.t('ui.ws.contract.duplicate_title', { title: original.title });
		void studio.loadBase(original);
		if (start?.kind === 'pdf_overlay') setKind('pdf_overlay');
		if (start?.file) void (start.kind === 'editor' ? studio.importWord(start.file) : studio.choosePdf(start.file));
	});
	function add(kind: ContractFieldType, role: string, x = 10, y = 12) {
		const overlay = studio.meta.kind === 'pdf_overlay';
		const f = studio.add(kind, role, overlay ? { page, x, y } : undefined);
		if (!overlay) editor?.insertField(f.id);
	}
	function remove(id: string) {
		editor?.removeField(id);
		studio.version.fields = studio.version.fields.filter((f) => f.id !== id);
		studio.selected = '';
	}
	function drop(raw: string, at: number, x: number, y: number) {
		const [kind, role] = raw.split('|');
		if (
			at === page &&
			contractFieldTypes.some((k) => k === kind) &&
			studio.version.signerRoles.some((r) => r.key === role)
		)
			add(kind as ContractFieldType, role, x, y);
	}
	const caption = (id: string) => {
		const f = studio.version.fields.find((f) => f.id === id);
		return f
			? f.label + ' · ' + (studio.version.signerRoles.find((r) => r.key === f.roleKey)?.label ?? '')
			: workspace.t('ui.ws.contract.field');
	};
	const tone = (id: string) => studio.toneOf(studio.version.fields.find((f) => f.id === id)?.roleKey ?? '');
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
	function leave() {
		if (!studio.dirty) return done();
		confirm = {
			title: workspace.t('ui.ws.contract.discard_title'),
			description: workspace.t('ui.ws.contract.discard_help'),
			confirmLabel: workspace.t('ui.ws.contract.discard'),
			destructive: true,
			onConfirm: done,
		};
	}
</script>

<form
	class="stuck-page studio -mx-4 -my-5 grid min-w-0 sm:-mx-6 sm:-my-6"
	aria-labelledby="{uid}-title"
	style:--studio-bar="{bar}px"
	onsubmit={(e) => {
		e.preventDefault();
		void studio.save();
	}}
>
	<!-- One bar for where you are, what it is, whether it is saved and the one primary action. -->
	<div class="stuck-bar z-20 lg:sticky lg:top-0" bind:clientHeight={bar}>
		<header class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background px-4 py-2 sm:px-6">
			<Button type="button" variant="ghost" size="sm" class="-ml-2 text-muted-foreground" onclick={leave}>
				<ArrowLeft class="size-4" aria-hidden="true" />{workspace.t('ui.ws.contract.templates')}
			</Button>
			<span class="hidden text-border sm:inline" aria-hidden="true">/</span>
			<h1 id="{uid}-title" class="sr-only">{studio.meta.title || workspace.t('ui.ws.contract.new_template')}</h1>
			<input
				class="h-9 max-w-[22rem] min-w-48 flex-[1_1_12rem] rounded-md border border-transparent bg-transparent px-2 text-lg font-semibold hover:border-input focus-visible:border-input"
				aria-label={workspace.t('ui.ws.contract.template_title')}
				placeholder={workspace.t('ui.ws.contract.template_title_placeholder')}
				required
				maxlength={160}
				bind:value={studio.meta.title}
				inert={studio.uncertain}
			/>
			<button
				type="button"
				class="inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs hover:bg-accent pointer-coarse:min-h-11"
				title={workspace.t('ui.ws.contract.tab_layout')}
				aria-controls="{uid}-panel"
				onclick={showLayout}
			>
				<SlidersHorizontal class="size-3.5 shrink-0" aria-hidden="true" />{workspace.t(scopeLabel(studio.meta.scope))} · {workspace.t(
					`ui.ws.contract.kind_${studio.meta.kind}`,
				)}
			</button>
			<span class="flex-1"></span>
			<span role="status" class="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
				<span
					class="size-1.5 rounded-full {studio.dirty ? 'bg-amber-500' : 'bg-green-600 dark:bg-green-400'}"
					aria-hidden="true"
				></span>{workspace.t(status)}
			</span>
			<div
				class="inline-flex rounded-lg border bg-muted/40 p-0.5"
				role="group"
				aria-label={workspace.t('ui.ws.contract.view')}
			>
				{#each ['edit', 'preview'] as const as mode (mode)}<button
						type="button"
						class="min-h-8 rounded-md px-3 text-sm aria-pressed:bg-background aria-pressed:shadow-sm pointer-coarse:min-h-10"
						aria-pressed={studio.mode === mode}
						onclick={() => (studio.mode = mode)}
					>
						{workspace.t(modes[mode])}
					</button>{/each}
			</div>
			<Button type="submit" disabled={studio.busy || (!studio.dirty && !studio.uncertain)}>
				{workspace.t(studio.uncertain ? 'ui.try_again' : 'ui.save')}
			</Button>
		</header>
	</div>

	{#if studio.error}<p role="alert" class="border-b bg-destructive/10 px-4 py-2 text-sm text-destructive sm:px-6">
			{studio.error}
		</p>{/if}
	{#each studio.warnings as warning (warning)}<p role="status" class="border-b px-4 py-2 text-sm sm:px-6">
			{workspace.t(warning)}
		</p>{/each}

	<div class="flex min-w-0 flex-wrap" inert={studio.uncertain || studio.busy}>
		<!-- The document: edited in place, or filled with sample data in the preview. -->
		<section
			class="min-w-0 flex-[999_1_36rem] bg-sunken px-4 pb-16 sm:px-6 lg:[--toolbar-top:var(--studio-bar)]"
			aria-label={workspace.t('ui.ws.contract.paper')}
		>
			{#if studio.mode === 'preview'}
				<div
					class="-mx-4 mb-4 flex flex-wrap items-center gap-3 border-b bg-background px-4 py-2 text-sm sm:-mx-6 sm:px-6"
				>
					<span class="text-muted-foreground">{workspace.t('ui.ws.contract.sample_with', { name: 'Léa Muster' })}</span>
					<span class="flex-1"></span>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={studio.meta.kind === 'pdf_overlay' && !studio.file}
						onclick={() => (pdf = true)}
					>
						<FileDown class="size-4" aria-hidden="true" />{workspace.t('ui.ws.pdf.preview')}
					</Button>
				</div>
				{#if studio.meta.kind === 'editor'}{#key studio.epoch}<RichDocument
							document={studio.sample()}
							editable={false}
							fieldCaption={caption}
							fieldTone={tone}
							logoUrl={workspace.session.tenant?.logoDataUrl}
						/>{/key}{:else if studio.file}<PdfPreview load={() => studio.preview()} />{/if}
			{:else if studio.meta.kind === 'editor'}
				{#key studio.epoch}{#if studio.version.documentJson}<RichDocument
							bind:this={editor}
							document={studio.version.documentJson}
							onchange={(d) => (studio.version.documentJson = d)}
							fieldCaption={caption}
							fieldTone={tone}
							logoUrl={workspace.session.tenant?.logoDataUrl}
							chooseField={(id) => studio.select(id)}
						>
							{#snippet toolbarEnd()}
								<DropdownMenu.Root>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}<Button
												{...props}
												type="button"
												variant="outline"
												size="sm"
												class="pointer-coarse:min-h-10"
											>
												<Plus class="size-4" aria-hidden="true" />{workspace.t('ui.ws.contract.field')}<ChevronDown
													class="size-4"
													aria-hidden="true"
												/>
											</Button>{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content align="end" class="max-h-[min(70vh,28rem)] w-60 overflow-y-auto">
										{#each studio.version.signerRoles as r, index (r.key)}
											{#if index > 0}<DropdownMenu.Separator />{/if}
											<DropdownMenu.Label class="flex items-center gap-2 text-xs font-normal text-muted-foreground">
												<span class="size-2 rounded-full {signerToneDots[studio.toneOf(r.key)]}" aria-hidden="true"
												></span>{r.label}
											</DropdownMenu.Label>
											{#each contractFieldTypes as kind (kind)}<DropdownMenu.Item onclick={() => add(kind, r.key)}>
													{workspace.t(fieldLabel(kind))}
												</DropdownMenu.Item>{/each}
										{/each}
									</DropdownMenu.Content>
								</DropdownMenu.Root>
							{/snippet}
						</RichDocument>{/if}{/key}
			{:else if studio.file}
				{#key studio.file}<div class="pt-4">
						<PdfSurface file={studio.file} thumbnails bind:pageIndex={page} ondropfield={drop}>
							{#snippet layer(at)}
								{#each studio.version.fields.filter((f) => f.overlay?.pageIndex === at) as f (f.id)}<OverlayField
										field={f}
										role={studio.version.signerRoles.find((r) => r.key === f.roleKey)?.label ?? ''}
										change={(b) => (f.overlay = b)}
										select={() => studio.select(f.id)}
									/>{/each}{/snippet}
						</PdfSurface>
						<p class="mt-2 text-xs text-muted-foreground">{workspace.t('ui.ws.contract.move_hint')}</p>
					</div>{/key}
			{:else}
				<div class="mx-auto max-w-xl pt-10">
					<FileDrop
						label={workspace.t('ui.ws.contract.base')}
						accept="application/pdf,.pdf"
						choose={(f) => void studio.choosePdf(f)}
					/>
				</div>
			{/if}
			{#if studio.mode === 'edit' && (studio.meta.kind === 'editor' || studio.file)}<StudioSignatures {studio} />{/if}
		</section>

		<!-- The inspector: who signs, the fields, and layout and delivery. -->
		<aside
			class="min-w-0 flex-[1_1_22rem] border-t bg-background lg:sticky lg:top-(--studio-bar) lg:max-h-[calc(100dvh-var(--studio-bar))] lg:min-h-[calc(100dvh-var(--studio-bar))] lg:max-w-sm lg:self-start lg:overflow-y-auto lg:border-t-0 lg:border-l"
			aria-label={workspace.t('ui.ws.contract.inspector')}
		>
			<div
				class="sticky top-0 z-10 flex border-b bg-background px-2"
				role="tablist"
				aria-label={workspace.t('ui.ws.contract.inspector')}
			>
				{#each studioTabs as tab (tab)}<button
						type="button"
						role="tab"
						id="{uid}-tab-{tab}"
						aria-selected={studio.tab === tab}
						tabindex={studio.tab === tab ? 0 : -1}
						class="-mb-px min-h-11 flex-auto scroll-mt-14 lg:scroll-mt-(--studio-bar) border-b-2 border-transparent px-1.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:text-foreground aria-selected:border-foreground aria-selected:text-foreground"
						onclick={() => (studio.tab = tab)}
						onkeydown={(e) => {
							const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
							if (!step) return;
							const next = studioTabs[(studioTabs.indexOf(tab) + step + studioTabs.length) % studioTabs.length];
							studio.tab = next;
							document.getElementById(`${uid}-tab-${next}`)?.focus();
						}}
					>
						{workspace.t(tabLabels[tab])}
					</button>{/each}
			</div>
			<div id="{uid}-panel" role="tabpanel" aria-labelledby="{uid}-tab-{studio.tab}" class="p-4">
				{#if studio.tab === 'signers'}<StudioSigners {studio} {add} {remove} refresh={() => editor?.refresh()} />
				{:else if studio.tab === 'fields'}<StudioFields {studio} {add} {remove} refresh={() => editor?.refresh()} />
				{:else}<StudioSettings {studio} {setKind} {layout} />{/if}
			</div>
		</aside>
	</div>
</form>
<D.Root bind:open={pdf}>
	<D.Content class="min-w-0 sm:max-w-3xl" closeLabel={workspace.t('ui.ws.close')}>
		<D.Header>
			<D.Title>{studio.meta.title || workspace.t('ui.ws.pdf.preview')}</D.Title><D.Description>
				{workspace.t('ui.ws.contract.sample_with', { name: 'Léa Muster' })}
			</D.Description>
		</D.Header>{#if pdf}<PdfPreview load={() => studio.preview()} />{/if}
	</D.Content>
</D.Root>
<ConfirmDialog bind:request={confirm} />

<style>
	/* The sheet lies on the desk. */
	.studio :global(.paper-host) {
		box-shadow:
			0 1px 2px rgb(0 0 0 / 0.08),
			0 24px 60px -12px rgb(0 0 0 / 0.35);
	}
</style>
