import type { ContractDocumentNode } from '@clinks/domain/contracts';
import type { PageFlow } from './page-flow.ts';
import { lineHeight, paginateRows, rowHeight } from './table-layout.ts';
import { wrap, inlineRuns, drawLine, lineColor, type Fonts, type Line } from './typography.ts';

const size = 9;

function measureRow(row: ContractDocumentNode, columns: number, width: number, fonts: Fonts) {
	const cells = Array.from({ length: columns }, (_, index) => {
		const cell = row.content?.[index];
		return (cell?.content ?? []).flatMap((paragraph) =>
			wrap(inlineRuns(paragraph, fonts, cell?.type === 'tableHeader'), size, width - 8),
		);
	});
	return { cells, lines: Math.max(1, ...cells.map((cell) => cell.length)) };
}

function drawCells(
	flow: PageFlow,
	cells: Line[][],
	box: { indent: number; width: number; start: number; count: number },
) {
	const { indent, width, start, count } = box;
	const height = rowHeight(count);
	cells.forEach((cell, index) => {
		const x = flow.margin + indent + index * width;
		flow.page.drawRectangle({ x, y: flow.y - height, width, height, borderWidth: 0.5, borderColor: lineColor });
		cell
			.slice(start, start + count)
			.forEach((line, j) => drawLine(flow.page, line, x + 4, flow.y - (j + 1) * lineHeight, size));
	});
	flow.y -= height;
}

export function drawContractTable(flow: PageFlow, node: ContractDocumentNode, indent: number) {
	const rows = node.content ?? [];
	if (!rows.length) return;
	const columns = Math.max(1, ...rows.map((row) => row.content?.length ?? 0));
	const width = (flow.contentWidth - indent) / columns;
	if (width <= 12) throw new Error('error.ws.contract_field_overflow');
	const first = rows[0].content ?? [];
	const hasHeader = first.length > 0 && first.every((cell) => cell.type === 'tableHeader');
	const layout = rows.map((row) => measureRow(row, columns, width, flow.fonts));
	const pages = paginateRows(
		layout.map((row) => row.lines),
		hasHeader,
		flow.top - flow.bottom,
		flow.y - flow.bottom,
	);
	for (const { row, start, count, nextPage } of pages) {
		if (nextPage) flow.nextPage();
		drawCells(flow, layout[row].cells, { indent, width, start, count });
	}
	flow.y -= 8;
}
