import type { ContractDocument } from '@clinks/domain/contracts';

export interface PreviewLine {
	text: string;
	heading: boolean;
}

interface Node {
	type?: string;
	text?: string;
	content?: unknown[];
}

const blocks = new Set(['paragraph', 'heading', 'listItem', 'tableCell', 'tableHeader']);

function textOf(node: Node): string {
	if (node.type === 'text') return node.text ?? '';
	if (node.type === 'placeholder') return '…';
	return (node.content ?? []).map((child) => textOf(child as Node)).join('');
}

/**
 * The first lines of a template's text for its miniature page. Placeholders show as «…»: the picture is there to
 * recognise a template, not to read it.
 */
export function previewLines(document: ContractDocument | null | undefined, limit = 9): PreviewLine[] {
	const lines: PreviewLine[] = [];
	const pending: Node[] = [...((document?.content ?? []) as Node[])].reverse();
	while (pending.length && lines.length < limit) {
		const node = pending.pop()!;
		if (
			node.type &&
			blocks.has(node.type) &&
			!(node.content ?? []).some((child) => blocks.has((child as Node).type ?? ''))
		) {
			const text = textOf(node)
				.replace(/\{\{[^}]*\}\}/g, '…')
				.replace(/\s+/g, ' ')
				.trim();
			// A line of nothing but placeholders says nothing in miniature.
			if (text.replace(/[…\s]/g, '')) lines.push({ text, heading: node.type === 'heading' });
		} else pending.push(...((node.content ?? []) as Node[]).slice().reverse());
	}
	return lines;
}
