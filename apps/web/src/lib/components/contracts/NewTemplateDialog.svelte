<script lang="ts">
	import FilePlus from '@lucide/svelte/icons/file-plus';
	import FileText from '@lucide/svelte/icons/file-text';
	import FileType from '@lucide/svelte/icons/file-type';
	import Copy from '@lucide/svelte/icons/copy';
	import * as D from '@clinks/ui/components/ui/dialog';
	import { Button } from '@clinks/ui/components/ui/button';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { StudioStart } from './TemplateStudio.svelte';

	/** «Neue Vorlage»: start empty, from a Word file, from a PDF form, or as a copy of an existing template. */
	let {
		open = $bindable(false),
		templates,
		start,
		copy,
	}: {
		open: boolean;
		templates: { id: string; title: string }[];
		start: (how: StudioStart) => void;
		copy: (id: string) => void;
	} = $props();
	const ws = useWorkspace(),
		uid = $props.id();
	let source = $state('');
	const option =
		'flex min-h-16 w-full cursor-pointer items-start gap-3 rounded-lg border border-input bg-background p-3 text-left hover:bg-accent focus-within:ring-2 focus-within:ring-ring';

	function choose(how: StudioStart) {
		open = false;
		start(how);
	}
	function file(kind: StudioStart['kind'], input: HTMLInputElement) {
		const picked = input.files?.[0];
		input.value = '';
		if (picked) choose({ kind, file: picked });
	}
</script>

<D.Root bind:open>
	<D.Content class="sm:max-w-lg" closeLabel={ws.t('ui.ws.close')}>
		<D.Header>
			<D.Title>{ws.t('ui.ws.contract.new_template')}</D.Title>
			<D.Description>{ws.t('ui.ws.contract.new_how')}</D.Description>
		</D.Header>
		<div class="grid gap-2">
			<button type="button" class={option} onclick={() => choose({ kind: 'editor' })}>
				<FilePlus class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<span>
					<span class="block font-medium">{ws.t('ui.ws.contract.new_blank')}</span>
					<span class="text-sm text-muted-foreground">{ws.t('ui.ws.contract.new_blank_help')}</span>
				</span>
			</button>
			<label class={option}>
				<FileText class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<span>
					<span class="block font-medium">{ws.t('ui.ws.contract.new_word')}</span>
					<span class="text-sm text-muted-foreground">{ws.t('ui.ws.contract.new_word_help')}</span>
				</span>
				<input class="sr-only" type="file" accept=".docx" onchange={(e) => file('editor', e.currentTarget)} />
			</label>
			<label class={option}>
				<FileType class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<span>
					<span class="block font-medium">{ws.t('ui.ws.contract.new_pdf')}</span>
					<span class="text-sm text-muted-foreground">{ws.t('ui.ws.contract.new_pdf_help')}</span>
				</span>
				<input
					class="sr-only"
					type="file"
					accept="application/pdf,.pdf"
					onchange={(e) => file('pdf_overlay', e.currentTarget)}
				/>
			</label>
			{#if templates.length}
				<div class="{option} cursor-default hover:bg-background">
					<Copy class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
					<div class="grid min-w-0 flex-1 gap-2">
						<label for="{uid}-copy" class="font-medium">{ws.t('ui.ws.contract.new_copy')}</label>
						<div class="flex gap-2">
							<select
								id="{uid}-copy"
								class="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
								bind:value={source}
							>
								<option value="">{ws.t('ui.ws.contract.choose_template')}</option>
								{#each templates as t (t.id)}<option value={t.id}>{t.title}</option>{/each}
							</select>
							<Button
								type="button"
								variant="outline"
								disabled={!source}
								onclick={() => {
									open = false;
									copy(source);
								}}
							>
								{ws.t('ui.ws.contract.duplicate')}
							</Button>
						</div>
					</div>
				</div>
			{/if}
		</div>
	</D.Content>
</D.Root>
