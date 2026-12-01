import type { ContractDocumentNode } from '@clinks/domain/contracts';
import type { PageFlow } from './page-flow.ts';
import { wrap, inlineRuns, drawLine, lineColor, type Line } from './typography.ts';
export function drawContractTable(flow: PageFlow, node: ContractDocumentNode, indent: number) {
	const rows = node.content ?? [];
	if (!rows.length) return;
	const count = Math.max(1, ...rows.map((r) => r.content?.length ?? 0));
	const cellW = (flow.contentWidth - indent) / count;
	if (cellW <= 12) throw new Error('error.ws.contract_field_overflow');
	const rowLines = (row: ContractDocumentNode) =>
		Array.from({ length: count }, (_, i) => {
			const c = row.content?.[i];
			return (c?.content ?? []).flatMap((p) =>
				wrap(inlineRuns(p, flow.fonts, c?.type === 'tableHeader'), 9, cellW - 8),
			);
		});
	const head =
		rows[0].content?.length && rows[0].content.every((c) => c.type === 'tableHeader') ? rowLines(rows[0]) : undefined;
	function linesIn(cells: Line[][]) {
		return Math.max(1, ...cells.map((c) => c.length));
	}
	function paint(cells: Line[][], from: number, n: number) {
		const h = n * 13 + 8;
		cells.forEach((cell, i) => {
			const x = flow.margin + indent + i * cellW;
			flow.page.drawRectangle({ x, y: flow.y - h, width: cellW, height: h, borderWidth: 0.5, borderColor: lineColor });
			cell.slice(from, from + n).forEach((line, j) => drawLine(flow.page, line, x + 4, flow.y - 13 - j * 13, 9));
		});
		flow.y -= h;
	}
	const headerHeight = head ? 8 + 13 * linesIn(head) : 0;
	if (headerHeight + 21 > flow.top - flow.bottom) throw new Error('error.ws.contract_field_overflow');
	for (let r = 0; r < rows.length; r++) {
		const cells = rowLines(rows[r]);
		let from = 0;
		const n = linesIn(cells);
		if (!r && head) flow.reserve(headerHeight + (rows.length > 1 ? 21 : 0));
		while (from < n) {
			if (
				flow.y - flow.bottom < 21 ||
				(!from && n * 13 + 8 <= flow.top - flow.bottom - headerHeight && n * 13 + 8 > flow.y - flow.bottom)
			) {
				flow.nextPage();
				if (r > 0 && head) paint(head, 0, linesIn(head));
			}
			const fit = Math.min(n - from, Math.floor((flow.y - flow.bottom - 8) / 13));
			if (fit <= 0) throw new Error('error.ws.contract_field_overflow');
			paint(cells, from, fit);
			from += fit;
		}
	}
	flow.y -= 8;
}
