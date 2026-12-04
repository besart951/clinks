import {
	PDFDocument,
	PDFArray,
	StandardFonts,
	PDFDict,
	PDFName,
	PDFStream,
	pushGraphicsState,
	popGraphicsState,
	concatTransformationMatrix,
} from 'pdf-lib';
import type { ContractOverlay } from '@clinks/domain/contracts';
import type { ContractPdfAssets } from './assets.ts';
import type { ContractPdfInput } from './model.ts';
import { loadBasePdf, maxBasePdfBytes, pageGeometry } from './pdf-input.ts';
import { fontsFor } from './typography.ts';
import { paintField } from './fields.ts';
type Matrix = [number, number, number, number, number, number];
/** Map the displayed CropBox's bottom-left coordinates to source page user space. */
export function displayTransform({ x, y, w, h, rotation }: ReturnType<typeof pageGeometry>): Matrix {
	switch (rotation) {
		case 90:
			return [0, 1, -1, 0, x + w, y];
		case 180:
			return [-1, 0, 0, -1, x + w, y + h];
		case 270:
			return [0, -1, 1, 0, x, y + h];
		default:
			return [1, 0, 0, 1, x, y];
	}
}
function stripActions(doc: PDFDocument) {
	const removed = new Set([
		'A',
		'AA',
		'OpenAction',
		'JS',
		'JavaScript',
		'Next',
		'XFA',
		'RichMediaContent',
		'RichMediaSettings',
		'EmbeddedFiles',
		'EF',
		'AF',
		'PresSteps',
	]);
	const visited = new Set<PDFDict | PDFArray>();
	const clean = (value: unknown) => {
		const obj = value instanceof PDFStream ? value.dict : value;
		if (!(obj instanceof PDFDict || obj instanceof PDFArray) || visited.has(obj)) return;
		visited.add(obj);
		if (obj instanceof PDFArray) {
			for (const v of obj.asArray()) clean(v);
			return;
		}
		for (const [key, v] of obj.entries()) {
			if (removed.has(key.decodeText())) obj.delete(key);
			else clean(v);
		}
	};
	for (const [, value] of doc.context.enumerateIndirectObjects()) clean(value);
}
function fieldBox(o: ContractOverlay, width: number, height: number) {
	if (
		![o.xPct, o.yPct, o.widthPct, o.heightPct].every(Number.isFinite) ||
		o.xPct < 0 ||
		o.yPct < 0 ||
		o.widthPct <= 0 ||
		o.heightPct <= 0 ||
		o.xPct + o.widthPct > 100.000001 ||
		o.yPct + o.heightPct > 100.000001
	)
		throw new Error('error.ws.contract_field_overflow');
	return {
		x: (width * o.xPct) / 100,
		y: height * (1 - (o.yPct + o.heightPct) / 100),
		width: (width * o.widthPct) / 100,
		height: (height * o.heightPct) / 100,
	};
}
type Form = ReturnType<PDFDocument['getForm']>;
type Field = ReturnType<Form['getFields']>[number];
/** Whether flattening can draw every widget of a field: it needs an appearance stream it can reference. */
function drawable(form: Form, field: Field) {
	// pdf-lib's own lookup for flattening; it throws where `flatten` would.
	const lookup = (form as unknown as { findWidgetAppearanceRef(f: Field, w: unknown): unknown })
		.findWidgetAppearanceRef;
	return field.acroField.getWidgets().every((widget) => {
		try {
			lookup.call(form, field, widget);
			return true;
		} catch {
			return false;
		}
	});
}
/**
 * Burns form fields into the pages. Fields that already look right keep their appearance. A field without one (common
 * in exported forms: "the viewer draws it") gets a plain one, and a field that cannot get one (an empty signature
 * field) is dropped: it would show nothing, and flattening it throws.
 */
async function flattenForm(source: PDFDocument) {
	const form = source.getForm();
	let font: Awaited<ReturnType<PDFDocument['embedFont']>> | undefined;
	for (const field of form.getFields()) {
		if (drawable(form, field)) continue;
		try {
			if ('defaultUpdateAppearances' in field && typeof field.defaultUpdateAppearances === 'function') {
				font ??= await source.embedFont(StandardFonts.Helvetica);
				field.defaultUpdateAppearances(font);
			}
		} catch {
			// Handled below like a field that has no appearance at all.
		}
		if (drawable(form, field)) continue;
		try {
			form.removeField(field);
		} catch {
			// A widget on no page: unlink the field so flattening never reaches it.
			form.acroForm.removeField(field.acroField);
		}
	}
	form.flatten({ updateFieldAppearances: false });
}
async function cleanBaseDocument(bytes: Uint8Array) {
	const source = await loadBasePdf(bytes);
	stripActions(source);
	// A fresh catalogue prevents document-level actions, attachments and name trees from being carried into the sealed copy.
	if (source.catalog.has(PDFName.of('AcroForm'))) await flattenForm(source);
	for (const page of source.getPages()) page.node.delete(PDFName.of('Annots'));
	const doc = await PDFDocument.create({ updateMetadata: false });
	for (const page of await doc.copyPages(source, source.getPageIndices())) doc.addPage(page);
	return doc;
}
export async function sanitizeBasePdf(bytes: Uint8Array) {
	const doc = await cleanBaseDocument(bytes);
	const cleaned = await doc.save();
	if (cleaned.byteLength > maxBasePdfBytes) throw Error('error.ws.contract_base_pdf_invalid');
	return { bytes: cleaned, pageCount: doc.getPageCount() };
}
export async function renderOverlayContractPdf(bytes: Uint8Array, input: ContractPdfInput, assets: ContractPdfAssets) {
	const doc = await cleanBaseDocument(bytes);
	doc.setTitle(input.title);
	doc.setLanguage(input.locale);
	const fonts = await fontsFor(doc, assets);
	for (const field of input.fields) {
		const overlay = field.overlay;
		if (
			!overlay ||
			!Number.isInteger(overlay.pageIndex) ||
			overlay.pageIndex < 0 ||
			overlay.pageIndex >= doc.getPageCount()
		)
			throw new Error('error.ws.contract_field_overflow');
		const page = doc.getPage(overlay.pageIndex),
			g = pageGeometry(page);
		page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...displayTransform(g)));
		paintField(page, fieldBox(overlay, g.width, g.height), field, input, fonts);
		page.pushOperators(popGraphicsState());
	}
	return doc.save();
}
