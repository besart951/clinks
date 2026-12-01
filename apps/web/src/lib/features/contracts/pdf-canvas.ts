import type { PDFDocumentProxy, PDFDocumentLoadingTask, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
/** Both studio and recipient view load the worker from the current deployment. */
export async function openContractPdf(data: ArrayBuffer): Promise<PDFDocumentLoadingTask> {
	const library = await import('pdfjs-dist');
	library.GlobalWorkerOptions.workerSrc = workerUrl;
	const options = { data, isEvalSupported: false, useWasm: false, enableXfa: false, isOffscreenCanvasSupported: false };
	return library.getDocument(options);
}
// Uploaded plans can have unusually long or wide pages. Bound each canvas on touch devices.
export function previewViewport(page: PDFPageProxy, scale: number) {
	const natural = page.getViewport({ scale: 1 });
	return page.getViewport({
		scale: Math.min(
			scale,
			4096 / natural.width,
			4096 / natural.height,
			Math.sqrt(6_000_000 / (natural.width * natural.height)),
		),
	});
}
export function paintPdfPage(
	pdf: PDFDocumentProxy,
	page: number,
	width: number,
	onReady?: () => void,
	onError?: () => void,
) {
	return (canvas: HTMLCanvasElement) => {
		let closed = false,
			render: RenderTask | undefined;
		async function draw() {
			try {
				const sheet = await pdf.getPage(page);
				if (closed) return;
				const original = sheet.getViewport({ scale: 1 });
				const viewport = previewViewport(sheet, Math.min(3, width / original.width));
				canvas.width = Math.ceil(viewport.width);
				canvas.height = Math.ceil(viewport.height);
				render = sheet.render({ canvas, viewport });
				await render.promise;
				if (!closed) onReady?.();
			} catch {
				if (!closed) onError?.();
			}
		}
		void draw();
		return () => {
			closed = true;
			render?.cancel();
		};
	};
}
