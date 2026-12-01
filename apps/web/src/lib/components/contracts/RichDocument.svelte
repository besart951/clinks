<script lang="ts">
	import { contractText, type ContractText } from '#lib/features/contracts/translate';
	import { onMount } from 'svelte';
	import {
		createDocumentEditor,
		runStudioAction,
		studioActions,
		type StudioAction,
	} from '#lib/features/contracts/document-editor';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { Editor } from '@tiptap/core';
	import { contractPlaceholders, type ContractDocument } from '@clinks/domain/contracts';

	let {
		t,
		document,
		logoUrl,
		editable = true,
		onchange,
		fieldCaption,
		fieldTone,
		chooseField,
	}: {
		logoUrl?: string | null;
		t?: ContractText;
		document: ContractDocument;
		editable?: boolean;
		onchange?: (d: ContractDocument) => void;
		fieldCaption?: (id: string) => string;
		fieldTone?: (id: string) => number;
		chooseField?: (id: string) => void;
	} = $props();
	const translate = contractText(() => t);
	let host: HTMLDivElement;
	let engine = $state.raw<Editor | null>(null),
		menu = $state(false);
	const names: Partial<Record<StudioAction, string>> = { h1: 'heading_one', h2: 'heading_two', h3: 'heading_three' };
	const translated = (a: StudioAction) => translate(`ui.ws.contract.action_${names[a] ?? a}`);
	const glyph: Record<StudioAction, string> = {
		h1: 'H1',
		h2: 'H2',
		h3: 'H3',
		bold: 'B',
		italic: 'I',
		underline: 'U',
		left: '⇤',
		center: '↔',
		right: '⇥',
		bullet: '•',
		number: '1.',
		table: '▦',
		rule: '―',
		break: '↵',
	};
	export function insertField(id: string) {
		// Keep focus in the field settings while inserting at the saved document selection.
		engine?.commands.insertContent({ type: 'contractField', attrs: { id } });
	}
	export function refresh() {
		engine?.commands.setContent($state.snapshot(document), { emitUpdate: false });
	}
	export function removeField(id: string) {
		if (!engine) return;
		const tr = engine.state.tr;
		const found: { pos: number; size: number }[] = [];
		engine.state.doc.descendants((n, pos) => {
			if (n.type.name === 'contractField' && n.attrs.id === id) found.push({ pos, size: n.nodeSize });
		});
		for (const f of found.reverse()) tr.delete(f.pos, f.pos + f.size);
		if (tr.docChanged) engine.view.dispatch(tr);
	}
	function format(a: StudioAction) {
		if (engine) runStudioAction(engine, a);
		menu = false;
	}
	function placeholder(key: string) {
		if (!key) return;
		engine?.commands.insertContent({ type: 'placeholder', attrs: { key } });
		engine?.view.focus();
		menu = false;
	}
	onMount(() => {
		engine = createDocumentEditor(host, document, {
			label: translate('ui.ws.contract.paper'),
			editable,
			placeholder: (key) => translate(`ui.ws.contract.ph_${key.replace('.', '_').toLowerCase()}`),
			tone: fieldTone,
			field: (id) => fieldCaption?.(id) ?? translate('ui.ws.contract.field'),
			update: (d) => onchange?.({ ...d, attrs: document.attrs }),
			chooseField,
			slash: editable
				? () => {
						menu = true;
					}
				: undefined,
		});
		return () => engine?.destroy();
	});
</script>

{#if editable}
	<div class="mb-2 flex flex-wrap gap-1" role="group" aria-label={translate('ui.ws.contract.format')}>
		{#each studioActions as a (a)}<Button
				type="button"
				variant="outline"
				class="min-h-11 min-w-11 px-2"
				aria-label={translated(a)}
				title={translated(a)}
				onclick={() => format(a)}
			>
				{glyph[a]}
			</Button>{/each}
		<label class="inline-flex min-h-11 min-w-0 items-center">
			<select
				class="min-h-11 max-w-full rounded-md border bg-background px-2 text-sm"
				aria-label={translate('ui.ws.contract.placeholder')}
				onchange={(e) => {
					placeholder(e.currentTarget.value);
					e.currentTarget.selectedIndex = 0;
				}}
			>
				<option value="">{translate('ui.ws.contract.placeholder')}</option>{#each contractPlaceholders as k (k)}<option
						value={k}
					>
						{translate(`ui.ws.contract.ph_${k.replace('.', '_').toLowerCase()}`)}
					</option>{/each}
			</select>
		</label>
	</div>
	{#if menu}<div
			class="mb-2 flex flex-wrap gap-1 rounded-md border p-2"
			role="group"
			aria-label={translate('ui.ws.contract.insert_menu')}
		>
			{#each studioActions as a (a)}<Button type="button" class="min-h-11" variant="ghost" onclick={() => format(a)}>
					{translated(a)}
				</Button>{/each}<Button
				type="button"
				variant="outline"
				class="min-h-11"
				onclick={() => {
					menu = false;
					engine?.commands.focus();
				}}
			>
				{translate('ui.ws.close')}
			</Button>
		</div>{/if}
{/if}
<div
	class="paper-host mx-auto grid w-full max-w-[46rem] content-start rounded-sm border bg-white text-neutral-900 shadow-sm"
	style:--paper-padding={Math.max(18, Math.min(140, Number(document.attrs?.margin ?? 48))) + 'px'}
>
	{#if (document.attrs?.showLogo && logoUrl) || document.attrs?.header}
		<div class="paper-heading flex flex-wrap items-center gap-3 text-sm font-semibold">
			{#if document.attrs?.showLogo && logoUrl}<img src={logoUrl} alt="" class="h-9 max-w-24 object-contain" />{/if}
			{#if typeof document.attrs?.header === 'string'}<span>{document.attrs.header}</span>{/if}
		</div>{/if}
	<div bind:this={host}></div>
</div>

<style>
	.paper-host {
		aspect-ratio: 210/297;
	}
	.paper-heading {
		padding: clamp(1rem, 5vw, var(--paper-padding));
		padding-bottom: 0;
	}

	.paper-host :global(.contract-paper) {
		min-height: clamp(18rem, 55vh, 58rem);
		padding: clamp(1rem, 5vw, var(--paper-padding));
		outline: none;
		overflow-wrap: anywhere;
		line-height: 1.55;
		font-size: 0.98rem;
	}
	.paper-host :global(.contract-paper:focus-visible) {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.paper-host :global(h1) {
		font-size: 1.7em;
		font-weight: 650;
	}
	.paper-host :global(h2) {
		font-size: 1.38em;
		font-weight: 650;
	}
	.paper-host :global(h3) {
		font-size: 1.12em;
		font-weight: 650;
	}
	.paper-host :global(p) {
		margin: 0.45em 0;
	}
	.paper-host :global(ul) {
		list-style: disc;
		padding-left: 1.6em;
	}
	.paper-host :global(ol) {
		list-style: decimal;
		padding-left: 1.6em;
	}
	.paper-host :global(table) {
		table-layout: fixed;
		width: 100%;
		border-collapse: collapse;
	}
	.paper-host :global(td),
	.paper-host :global(th) {
		border: 1px solid #a9b4bc;
		padding: 0.35em;
		text-align: left;
	}
	.paper-host :global(hr) {
		border-top: 1px solid #94a3b8;
		margin: 0.8rem 0;
	}
	.paper-host :global([data-page-break]) {
		border-top-style: dashed;
	}
	.paper-host :global(.studio-chip) {
		font-size: 0.88em;
		padding: 0.12em 0.4em;
		border-radius: 0.25em;
		background: #e0f2fe;
		color: #0c4a6e;
		box-decoration-break: clone;
	}
	.paper-host :global([data-contract-node='placeholder']) {
		color: #4a3472;
		background: #f3e8ff;
	}

	.paper-host :global([data-tone='1']) {
		background: #dcfce7;
		color: #14532d;
	}
	.paper-host :global([data-tone='2']) {
		background: #ffedd5;
		color: #7c2d12;
	}
	.paper-host :global([data-tone='3']) {
		background: #fce7f3;
		color: #831843;
	}
</style>
