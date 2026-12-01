import { Editor, Node, mergeAttributes, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import type { ContractDocument } from '@clinks/domain/contracts';
export type StudioAction =
	| 'h1'
	| 'h2'
	| 'h3'
	| 'bold'
	| 'italic'
	| 'underline'
	| 'left'
	| 'center'
	| 'right'
	| 'bullet'
	| 'number'
	| 'table'
	| 'rule'
	| 'break';
export const studioActions: StudioAction[] = [
	'h1',
	'h2',
	'h3',
	'bold',
	'italic',
	'underline',
	'left',
	'center',
	'right',
	'bullet',
	'number',
	'table',
	'rule',
	'break',
];
function chip(
	name: 'placeholder' | 'contractField',
	attr: 'key' | 'id',
	caption: (id: string) => string,
	tone?: (id: string) => number,
) {
	return Node.create({
		name,
		group: 'inline',
		inline: true,
		atom: true,
		selectable: true,
		addAttributes() {
			return { [attr]: { default: '' } };
		},
		parseHTML() {
			return [{ tag: 'span[data-contract-node="' + name + '"]' }];
		},
		renderHTML({ node, HTMLAttributes }) {
			const key = String(node.attrs[attr]);
			return [
				'span',
				mergeAttributes(HTMLAttributes, {
					'data-contract-node': name,
					'data-key': key,
					'data-tone': tone?.(key),
					class: 'studio-chip',
					contenteditable: 'false',
				}),
				caption(key),
			];
		},
	});
}
export function createDocumentEditor(
	el: HTMLElement,
	initial: ContractDocument,
	opts: {
		label: string;
		editable: boolean;
		placeholder: (key: string) => string;
		field: (id: string) => string;
		tone?: (id: string) => number;
		update: (d: ContractDocument) => void;
		chooseField?: (id: string) => void;
		slash?: () => void;
	},
) {
	return new Editor({
		element: el,
		editable: opts.editable,
		content: initial as JSONContent,
		extensions: [
			StarterKit.configure({
				heading: { levels: [1, 2, 3] },
				blockquote: false,
				code: false,
				codeBlock: false,
				link: false,
				strike: false,
			}),
			TextAlign.configure({ types: ['heading', 'paragraph'] }),
			TableKit,
			chip('placeholder', 'key', opts.placeholder),
			chip('contractField', 'id', opts.field, opts.tone),
			Node.create({
				name: 'pageBreak',
				group: 'block',
				atom: true,
				parseHTML: () => [{ tag: 'hr[data-page-break]' }],
				renderHTML: () => ['hr', { 'data-page-break': 'true' }],
			}),
		],
		editorProps: {
			attributes: { class: 'contract-paper', 'aria-label': opts.label, role: 'textbox', 'aria-multiline': 'true' },
			handleClickOn: (_v, _pos, node) => {
				if (node.type.name === 'contractField' && opts.chooseField) {
					opts.chooseField(String(node.attrs.id));
					return true;
				}
				return false;
			},
			handleKeyDown: (_v, event) => {
				if (event.key === '/' && opts.slash) {
					event.preventDefault();
					opts.slash();
					return true;
				}
				return false;
			},
		},
		onUpdate: ({ editor }) => opts.update(editor.getJSON() as ContractDocument),
	});
}
export function runStudioAction(editor: Editor, action: StudioAction) {
	editor.view.focus();
	const chain = editor.chain();
	switch (action) {
		case 'h1':
		case 'h2':
		case 'h3':
			return chain.toggleHeading({ level: action === 'h1' ? 1 : action === 'h2' ? 2 : 3 }).run();
		case 'bold':
			return chain.toggleBold().run();
		case 'italic':
			return chain.toggleItalic().run();
		case 'underline':
			return chain.toggleUnderline().run();
		case 'left':
		case 'center':
		case 'right':
			return chain.setTextAlign(action).run();
		case 'bullet':
			return chain.toggleBulletList().run();
		case 'number':
			return chain.toggleOrderedList().run();
		case 'rule':
			return chain.setHorizontalRule().run();
		case 'break':
			return chain.insertContent({ type: 'pageBreak' }).run();
		case 'table':
			return chain.insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run();
	}
}
