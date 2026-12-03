// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Consumers compile this source outside the package tsconfig and need the browser-only module declaration.
/// <reference path="./imports.d.ts" />
import { parseDocument } from 'htmlparser2';
import { linkContractPlaceholders, type ContractDocument, type ContractDocumentNode } from '@clinks/domain/contracts';
import { invalidDocx, validatedWordArchive } from './docx-archive.ts';

type HtmlNode = ReturnType<typeof parseDocument>['children'][number];
const marks: Record<string, string> = { b: 'bold', strong: 'bold', i: 'italic', em: 'italic', u: 'underline' };
function inline(nodes: HtmlNode[], style: string[] = []): ContractDocumentNode[] {
	return nodes.flatMap((el): ContractDocumentNode[] => {
		if (el.type === 'text')
			return el.data
				? [{ type: 'text', text: el.data, ...(style.length ? { marks: style.map((type) => ({ type })) } : {}) }]
				: [];
		if (el.type !== 'tag') return [];
		if (el.name === 'br') return [{ type: 'hardBreak' }];
		if (Object.hasOwn(marks, el.name)) return inline(el.children, [...new Set([...style, marks[el.name]])]);
		if (['a', 'span', 'sub', 'sup'].includes(el.name)) return inline(el.children, style);
		return [];
	});
}
function blocks(nodes: HtmlNode[]): ContractDocumentNode[] {
	const output: ContractDocumentNode[] = [];
	let pending: HtmlNode[] = [];
	const flush = () => {
		const content = inline(pending);
		if (content.some((n) => n.text?.trim() || n.type === 'hardBreak')) output.push({ type: 'paragraph', content });
		pending = [];
	};
	for (const el of nodes) {
		if (el.type !== 'tag') {
			if (el.type === 'text') pending.push(el);
			continue;
		}
		const name = el.name;
		if (['span', 'a', 'br', ...Object.keys(marks)].includes(name)) {
			pending.push(el);
			continue;
		}
		flush();
		if (name === 'p' || /^h[1-6]$/.test(name)) {
			output.push({
				type: name === 'p' ? 'paragraph' : 'heading',
				...(name === 'p' ? {} : { attrs: { level: Math.min(3, Number(name[1])) } }),
				content: inline(el.children),
			});
		} else if (['ul', 'ol', 'li', 'table', 'tr', 'th', 'td'].includes(name)) {
			const types: Record<string, string> = {
				ul: 'bulletList',
				ol: 'orderedList',
				li: 'listItem',
				table: 'table',
				tr: 'tableRow',
				th: 'tableHeader',
				td: 'tableCell',
			};
			const content = blocks(el.children);
			if (!content.length && ['li', 'td', 'th'].includes(name)) content.push({ type: 'paragraph' });
			output.push({ type: types[name], content });
		} else if (['thead', 'tbody', 'tfoot', 'div'].includes(name)) {
			output.push(...blocks(el.children));
		}
	}
	flush();
	return output;
}
// Only structural nodes and textual marks are copied. URLs, styles, attributes and executable nodes never enter the editor.
export function wordHtmlToDocument(html: string): ContractDocument {
	const content = blocks(parseDocument(html).children);
	return linkContractPlaceholders({ type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] });
}
export async function importDocxToTiptap(bytes: Uint8Array) {
	const checked = validatedWordArchive(bytes);
	try {
		const { default: mammoth } = await import('mammoth/mammoth.browser.js');
		const result = await mammoth.convertToHtml(
			{ arrayBuffer: new Uint8Array(checked.archive).buffer },
			{
				includeEmbeddedStyleMap: false,
				externalFileAccess: false,
				styleMap: ['u => u'],
				convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
			},
		);
		const warnings = checked.unsupported || result.messages.length ? ['ui.ws.contract_docx_warning' as const] : [];
		return { documentJson: wordHtmlToDocument(result.value), warnings };
	} catch {
		throw invalidDocx();
	}
}
