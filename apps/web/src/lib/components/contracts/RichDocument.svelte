<script lang="ts">
	import { useWorkspace } from '#lib/workspace.svelte';
	import { onMount, type Snippet } from 'svelte';
	import {
		blockStyles,
		createDocumentEditor,
		insertActions,
		isStudioActionActive,
		runStudioAction,
		toolbarGroups,
		type StudioAction,
	} from '#lib/features/contracts/document-editor';
	import { placeholderGroups, placeholderLabel } from '#lib/features/contracts/placeholders';
	import { rovingToolbar } from '#lib/features/contracts/roving-toolbar';
	import * as DropdownMenu from '@clinks/ui/components/ui/dropdown-menu';
	import { Button } from '@clinks/ui/components/ui/button';
	import type { Editor } from '@tiptap/core';
	import type { Component } from 'svelte';
	import type { ContractDocument } from '@clinks/domain/contracts';
	import Bold from '@lucide/svelte/icons/bold';
	import Italic from '@lucide/svelte/icons/italic';
	import Underline from '@lucide/svelte/icons/underline';
	import AlignLeft from '@lucide/svelte/icons/align-left';
	import AlignCenter from '@lucide/svelte/icons/align-center';
	import AlignRight from '@lucide/svelte/icons/align-right';
	import List from '@lucide/svelte/icons/list';
	import ListOrdered from '@lucide/svelte/icons/list-ordered';
	import Table from '@lucide/svelte/icons/table';
	import Minus from '@lucide/svelte/icons/minus';
	import SeparatorHorizontal from '@lucide/svelte/icons/separator-horizontal';
	import Pilcrow from '@lucide/svelte/icons/pilcrow';
	import Heading1 from '@lucide/svelte/icons/heading-1';
	import Heading2 from '@lucide/svelte/icons/heading-2';
	import Heading3 from '@lucide/svelte/icons/heading-3';
	import Braces from '@lucide/svelte/icons/braces';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	let {
		content,
		fields,
		onchange,
		toolbarEnd,
	}: {
		content: { document: ContractDocument; logoUrl?: string | null };
		fields: { caption: (id: string) => string; tone?: (id: string) => number; choose?: (id: string) => void };
		/** Without a writer this is a read-only preview. */
		onchange?: (d: ContractDocument) => void;
		toolbarEnd?: Snippet;
	} = $props();
	const { document, logoUrl } = $derived(content);
	const editable = $derived(!!onchange);
	const { caption: fieldCaption, tone: fieldTone, choose: chooseField } = $derived(fields);
	const workspace = useWorkspace();
	const translate = workspace.t.bind(workspace);
	let host: HTMLDivElement;
	let engine = $state.raw<Editor | null>(null),
		/** Bumped on every editor transaction so active states re-read. */
		tick = $state(0),
		placeholders = $state(false),
		inserts = $state(false);
	const labels = {
		paragraph: 'ui.ws.contract.action_paragraph',
		h1: 'ui.ws.contract.action_heading_one',
		h2: 'ui.ws.contract.action_heading_two',
		h3: 'ui.ws.contract.action_heading_three',
		bold: 'ui.ws.contract.action_bold',
		italic: 'ui.ws.contract.action_italic',
		underline: 'ui.ws.contract.action_underline',
		left: 'ui.ws.contract.action_left',
		center: 'ui.ws.contract.action_center',
		right: 'ui.ws.contract.action_right',
		bullet: 'ui.ws.contract.action_bullet',
		number: 'ui.ws.contract.action_number',
		table: 'ui.ws.contract.action_table',
		rule: 'ui.ws.contract.action_rule',
		break: 'ui.ws.contract.action_break',
	} as const satisfies Record<StudioAction, string>;
	const icons = {
		paragraph: Pilcrow,
		h1: Heading1,
		h2: Heading2,
		h3: Heading3,
		bold: Bold,
		italic: Italic,
		underline: Underline,
		left: AlignLeft,
		center: AlignCenter,
		right: AlignRight,
		bullet: List,
		number: ListOrdered,
		table: Table,
		rule: Minus,
		break: SeparatorHorizontal,
	} as const satisfies Record<StudioAction, Component>;
	const groupLabels = [
		'ui.ws.contract.group_marks',
		'ui.ws.contract.group_align',
		'ui.ws.contract.group_lists',
	] as const satisfies { length: (typeof toolbarGroups)['length'] };
	const shortcuts: Partial<Record<StudioAction, string>> = { bold: 'Ctrl+B', italic: 'Ctrl+I', underline: 'Ctrl+U' };
	const label = (a: StudioAction) => translate(labels[a]) + (shortcuts[a] ? ` (${shortcuts[a]})` : '');
	function active(a: StudioAction) {
		void tick; // re-read after each editor transaction
		return engine ? isStudioActionActive(engine, a) : false;
	}
	const block = $derived(blockStyles.find((style) => active(style)) ?? 'paragraph');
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
	}
	function placeholder(key: string) {
		engine?.chain().focus().insertContent({ type: 'placeholder', attrs: { key } }).run();
	}
	onMount(() => {
		engine = createDocumentEditor(host, document, {
			label: translate('ui.ws.contract.paper'),
			editable,
			placeholder: (key) => placeholderLabel(translate, key),
			tone: fieldTone,
			field: (id) => fieldCaption(id),
			update: (d) => onchange?.({ ...d, attrs: document.attrs }),
			chooseField,
			slash: editable ? () => (placeholders = true) : undefined,
		});
		engine.on('transaction', () => tick++);
		return () => engine?.destroy();
	});
</script>

{#if editable}
	<div
		class="sticky top-[var(--toolbar-top,0px)] z-10 -mx-4 mb-4 flex flex-wrap items-center gap-0.5 border-b bg-background/95 px-4 py-2 backdrop-blur"
		role="toolbar"
		aria-label={translate('ui.ws.contract.format')}
		{@attach rovingToolbar}
	>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}<Button
						{...props}
						type="button"
						variant="outline"
						size="sm"
						class="min-w-36 justify-between pointer-coarse:min-h-10"
						aria-label={translate('ui.ws.contract.block_style') + ': ' + translate(labels[block])}
					>
						{translate(labels[block])}<ChevronDown class="size-4" aria-hidden="true" />
					</Button>{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start">
				{#each blockStyles as style (style)}{@const Icon = icons[style]}<DropdownMenu.Item
						onclick={() => format(style)}
					>
						<Icon class="size-4" aria-hidden="true" />{translate(labels[style])}
					</DropdownMenu.Item>{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{#each toolbarGroups as group, index (index)}
			<span class="mx-1 h-5 w-px bg-border" role="separator" aria-orientation="vertical"></span>
			<div class="flex items-center gap-0.5" role="group" aria-label={translate(groupLabels[index])}>
				{#each group as a (a)}{@const Icon = icons[a]}<Button
						type="button"
						variant="ghost"
						size="icon"
						class="size-8 aria-pressed:bg-accent pointer-coarse:size-10"
						aria-label={label(a)}
						title={label(a)}
						aria-pressed={active(a)}
						onclick={() => format(a)}
					>
						<Icon class="size-4" aria-hidden="true" />
					</Button>{/each}
			</div>
		{/each}
		<span class="mx-1 h-5 w-px bg-border" role="separator" aria-orientation="vertical"></span>
		<DropdownMenu.Root bind:open={inserts}>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}<Button
						{...props}
						type="button"
						variant="ghost"
						size="sm"
						class="pointer-coarse:min-h-10"
					>
						{translate('ui.ws.contract.insert')}<ChevronDown class="size-4" aria-hidden="true" />
					</Button>{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="start">
				{#each insertActions as a (a)}{@const Icon = icons[a]}<DropdownMenu.Item onclick={() => format(a)}>
						<Icon class="size-4" aria-hidden="true" />{translate(labels[a])}
					</DropdownMenu.Item>{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		<span class="flex-1"></span>
		<DropdownMenu.Root bind:open={placeholders}>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}<Button
						{...props}
						type="button"
						variant="outline"
						size="sm"
						class="pointer-coarse:min-h-10"
						title={translate('ui.ws.contract.placeholder_hint')}
					>
						<Braces class="size-4" aria-hidden="true" />{translate('ui.ws.contract.placeholder')}
					</Button>{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end" class="max-h-[min(70vh,28rem)] w-64 overflow-y-auto">
				{#each placeholderGroups as group, index (group.label)}
					{#if index > 0}<DropdownMenu.Separator />{/if}
					<DropdownMenu.Label class="text-xs font-normal text-muted-foreground">
						{translate(group.label)}
					</DropdownMenu.Label>
					{#each group.keys as key (key)}<DropdownMenu.Item onclick={() => placeholder(key)}>
							{placeholderLabel(translate, key)}
						</DropdownMenu.Item>{/each}
				{/each}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
		{@render toolbarEnd?.()}
	</div>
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
		color: #3730a3;
		background: #e0e7ff;
	}
	.paper-host :global([data-contract-node='contractField']) {
		cursor: pointer;
		border: 1px dashed currentColor;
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
