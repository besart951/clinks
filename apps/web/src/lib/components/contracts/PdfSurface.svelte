<script lang="ts">
	import { contractText, type ContractText } from '#lib/components/contracts/translate';
	import { onMount, type Snippet } from 'svelte';
	import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';

	import { openContractPdf, paintPdfPage } from '#lib/features/contracts/pdf-canvas';
	import { Button } from '@clinks/ui/components/ui/button';
	let {
		source,
		events,
		layer,
		pageIndex = $bindable(0),
	}: {
		source: { file: Blob; t?: ContractText; thumbnails?: boolean };
		pageIndex?: number;
		layer?: Snippet<[number]>;
		events: {
			onpaint?: (pageIndex: number) => void;
			onerror?: () => void;
			ondropfield?: (kind: string, pageIndex: number, x: number, y: number) => void;
		};
	} = $props();
	const { file, t, thumbnails = false } = $derived(source);
	const { onpaint, onerror, ondropfield } = $derived(events);
	const translate = contractText(() => t);
	let pdf = $state.raw<PDFDocumentProxy | null>(null),
		error = $state(false),
		zoom = $state(false),
		showPages = $state(false);
	onMount(() => {
		let closed = false,
			job: PDFDocumentLoadingTask | undefined;
		async function load() {
			try {
				const data = await file.arrayBuffer();
				if (closed) return;
				job = await openContractPdf(data);
				if (closed) {
					await job.destroy();
					return;
				}
				const result = await job.promise;
				if (!closed) pdf = result;
			} catch {
				if (!closed) failed();
			}
		}
		void load();
		return () => {
			closed = true;
			void job?.destroy();
		};
	});
	function failed() {
		error = true;
		onerror?.();
	}
	function drop(e: DragEvent & { currentTarget: HTMLElement }) {
		if (!ondropfield) return;
		e.preventDefault();
		const b = e.currentTarget.getBoundingClientRect();
		ondropfield(
			e.dataTransfer?.getData('text/x-clinks-field') ?? '',
			pageIndex,
			((e.clientX - b.left) * 100) / b.width,
			((e.clientY - b.top) * 100) / b.height,
		);
	}
</script>

{#if error}<p role="alert">{translate('ui.ws.pdf.preview_failed')}</p>
{:else if pdf}
	<div class="flex min-w-0 flex-wrap items-center gap-1 py-1">
		<Button
			type="button"
			class="min-h-11 min-w-11"
			variant="outline"
			disabled={!pageIndex}
			aria-label={translate('ui.ws.pdf.previous')}
			onclick={() => pageIndex--}
		>
			‹
		</Button>
		<span class="px-1 text-sm tabular-nums" aria-live="polite">
			{translate('ui.ws.pdf.page', { page: pageIndex + 1, count: pdf.numPages })}
		</span>
		<Button
			type="button"
			class="min-h-11 min-w-11"
			variant="outline"
			disabled={pageIndex >= pdf.numPages - 1}
			aria-label={translate('ui.ws.pdf.next')}
			onclick={() => pageIndex++}
		>
			›
		</Button>
		<Button type="button" class="min-h-11" variant="outline" aria-pressed={zoom} onclick={() => (zoom = !zoom)}>
			{translate('ui.ws.pdf.magnify')}
		</Button>
		{#if thumbnails}<Button
				type="button"
				class="min-h-11"
				variant="ghost"
				aria-expanded={showPages}
				onclick={() => (showPages = !showPages)}
			>
				{translate('ui.ws.contract.pages')}
			</Button>{/if}
	</div>
	{#if showPages}<div class="flex max-w-full gap-2 overflow-x-auto py-2">
			{#each Array.from({ length: pdf.numPages }, (_, i) => i) as i (i)}
				<button
					type="button"
					class="min-h-11 w-16 shrink-0 rounded border p-1 text-xs"
					aria-label={translate('ui.ws.pdf.page', { page: i + 1, count: pdf.numPages })}
					onclick={() => (pageIndex = i)}
				>
					<canvas class="w-full" aria-hidden="true" {@attach paintPdfPage(pdf, i + 1, 100)}></canvas>{i + 1}
				</button>
			{/each}
		</div>{/if}
	<div class="max-h-[66dvh] min-w-0 overflow-auto rounded border bg-muted/30">
		{#key pageIndex}<div class="relative mx-auto bg-white" style:width={zoom ? '180%' : '100%'}>
				<canvas
					class="block h-auto w-full"
					aria-label={translate('ui.ws.pdf.page', { page: pageIndex + 1, count: pdf.numPages })}
					{@attach paintPdfPage(pdf, pageIndex + 1, 1650, () => onpaint?.(pageIndex), failed)}
				></canvas>
				{#if layer}<div
						class="absolute inset-0"
						role="group"
						aria-label={translate('ui.ws.contract.fields')}
						ondragover={(e) => {
							if (ondropfield) e.preventDefault();
						}}
						ondrop={drop}
					>
						{@render layer(pageIndex)}
					</div>{/if}
			</div>{/key}
	</div>
{:else}<p role="status">{translate('ui.loading')}</p>{/if}
