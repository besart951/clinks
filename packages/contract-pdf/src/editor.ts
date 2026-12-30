import { PDFDocument } from 'pdf-lib';
import type { ContractPdfAssets } from './assets.ts';
import type { ContractEditorPdfInput } from './model.ts';
import { fontsFor } from './typography.ts';
import { editorPages } from './editor-pages.ts';
import { renderBlocks } from './editor-blocks.ts';
import { EditorFields } from './editor-fields.ts';

export async function renderEditorContractPdf(input: ContractEditorPdfInput, assets: ContractPdfAssets) {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.setTitle(input.title);
	doc.setLanguage(input.locale);
	const pages = await editorPages(doc, await fontsFor(doc, assets), input);
	const fields = new EditorFields(pages.flow, input);
	renderBlocks(pages.flow, input.documentJson, (id, indent) => fields.draw(id, indent));
	fields.appendRemaining();
	pages.decorate();
	return doc.save();
}
