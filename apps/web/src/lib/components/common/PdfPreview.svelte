<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
	import { openContractPdf, previewViewport } from '#lib/features/contracts/pdf-canvas';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { ApiError } from '#lib/data/api-error';

	let { load }: { load: () => Promise<Blob> } = $props();
	const workspace = useWorkspace();
	let pdf = $state.raw<PDFDocumentProxy | null>(null);
	let page = $state(1);
	let enlarged = $state(false);
	let text = $state('');
	let busy = $state(true);
	let error = $state('');
	const pageLabel = $derived(workspace.t('ui.ws.pdf.page', { page, count: pdf?.numPages ?? 0 }));

	onMount(() => {
		let closed = false;
		let task: PDFDocumentLoadingTask | undefined;
		async function open() {
			try {
				const blob = await load();
				const data = await blob.arrayBuffer();
				if (closed) return;
				task = await openContractPdf(data);
				if (closed) {
					await task.destroy();
					return;
				}
				const document = await task.promise;
				if (!closed) pdf = document;
			} catch (cause) {
				if (!closed) {
					error = cause instanceof ApiError ? cause.message : workspace.t('ui.ws.pdf.preview_failed');
					busy = false;
				}
			}
		}
		void open();
		return () => {
			closed = true;
			void task?.destroy();
		};
	});

	function draw(document: PDFDocumentProxy, number: number) {
		return (canvas: HTMLCanvasElement) => {
			let disposed = false;
			let rendering: RenderTask | undefined;
			async function paint() {
				busy = true;
				text = '';
				try {
					const sheet = await document.getPage(number);
					if (disposed) return;
					const viewport = previewViewport(sheet, 2);
					canvas.width = Math.ceil(viewport.width);
					canvas.height = Math.ceil(viewport.height);
					rendering = sheet.render({ canvas, viewport });
					await rendering.promise;
					const content = await sheet.getTextContent();
					if (!disposed) text = content.items.flatMap((item) => ('str' in item ? [item.str] : [])).join(' ');
				} catch {
					if (!disposed) error = workspace.t('ui.ws.pdf.preview_failed');
				} finally {
					if (!disposed) busy = false;
				}
			}
			void paint();
			return () => {
				disposed = true;
				rendering?.cancel();
			};
		};
	}
</script>

{#if error}
	<p role="alert">{error}</p>
{:else}
	{#if pdf}
		<div class="flex items-center justify-center gap-3">
			{#if pdf.numPages > 1}
				<Button
					size="icon-sm"
					variant="outline"
					aria-label={workspace.t('ui.ws.pdf.previous')}
					disabled={page === 1}
					onclick={() => page--}
				>
					<ChevronLeft />
				</Button>
				<span aria-live="polite">{pageLabel}</span>
				<Button
					size="icon-sm"
					variant="outline"
					aria-label={workspace.t('ui.ws.pdf.next')}
					disabled={page === pdf.numPages}
					onclick={() => page++}
				>
					<ChevronRight />
				</Button>
			{/if}
			<Button
				size="icon-sm"
				variant="outline"
				aria-label={workspace.t('ui.ws.pdf.magnify')}
				aria-pressed={enlarged}
				onclick={() => (enlarged = !enlarged)}
			>
				{#if enlarged}<ZoomOut />{:else}<ZoomIn />{/if}
			</Button>
		</div>
		{#key page}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Arrow keys must scroll a zoomed PDF page.) -->
			<figure
				tabindex="0"
				class="max-h-[68dvh] min-w-0 overflow-auto rounded border bg-white"
				aria-busy={busy}
				aria-label={pageLabel}
			>
				<canvas
					{@attach draw(pdf, page)}
					aria-hidden="true"
					class="block h-auto max-w-none"
					style:width={enlarged ? '250%' : '100%'}
				></canvas>
				<figcaption class="sr-only">{text}</figcaption>
			</figure>
		{/key}
	{/if}
	{#if busy}<p role="status" class="text-muted-foreground text-sm">{workspace.t('ui.loading')}</p>{/if}
{/if}
