import type { ContractDocumentNode as Node } from '@clinks/domain/contracts';
import type { PageFlow } from './page-flow.ts';
import { inlineRuns, lineColor, type Run } from './typography.ts';
import { drawContractTable } from './table.ts';

type FieldRenderer = (id: string, indent: number) => void;
type BlockRenderer = (node: Node, indent: number, marker: string) => void;

function paragraph(flow: PageFlow, field: FieldRenderer): BlockRenderer {
	return (node, indent, marker) => {
		const heading = node.type === 'heading';
		const size = heading ? ([21, 16, 13][Number(node.attrs?.level ?? 1) - 1] ?? 13) : 11;
		let runs: Run[] = marker ? [{ text: marker, font: flow.fonts.bold }] : [];
		function flush() {
			if (!runs.length) return;
			flow.paragraph(runs, size, indent, node.attrs?.textAlign);
			runs = [];
		}
		for (const child of node.content ?? []) {
			if (child.type === 'contractField') {
				flush();
				field(String(child.attrs?.id), indent);
			} else runs.push(...inlineRuns(child, flow.fonts, heading));
		}
		if (!runs.length && !node.content?.length) runs.push({ text: '', font: flow.fonts.regular });
		flush();
	};
}

function list(node: Node, indent: number, render: BlockRenderer) {
	const start = Number(node.attrs?.start ?? 1);
	for (const [index, item] of (node.content ?? []).entries()) {
		const marker = node.type === 'bulletList' ? '• ' : String(start + index) + '. ';
		for (const [position, child] of (item.content ?? []).entries())
			render(child, indent + 15, position === 0 ? marker : '');
	}
}

function divider(flow: PageFlow, indent: number) {
	flow.reserve(14);
	flow.page.drawLine({
		start: { x: flow.margin + indent, y: flow.y - 5 },
		end: { x: flow.margin + flow.contentWidth, y: flow.y - 5 },
		thickness: 0.8,
		color: lineColor,
	});
	flow.y -= 14;
}

/** Each block renderer owns its layout. Container nodes only traverse children. */
export function renderBlocks(flow: PageFlow, document: Node, field: FieldRenderer) {
	const text = paragraph(flow, field);
	const items: BlockRenderer = (node, indent) => list(node, indent, render);
	const handlers = new Map<string, BlockRenderer>([
		['paragraph', text],
		['heading', text],
		['bulletList', items],
		['orderedList', items],
		['table', (node, indent) => drawContractTable(flow, node, indent)],
		['pageBreak', () => flow.nextPage()],
		['horizontalRule', (_, indent) => divider(flow, indent)],
		['contractField', (node, indent) => field(String(node.attrs?.id), indent)],
	]);

	function render(node: Node, indent = 0, marker = '') {
		if (indent > flow.contentWidth - 70) throw new Error('error.ws.contract_field_overflow');
		const handler = handlers.get(node.type);
		if (handler) return handler(node, indent, marker);
		for (const child of node.content ?? []) render(child, indent);
	}
	render(document);
}
