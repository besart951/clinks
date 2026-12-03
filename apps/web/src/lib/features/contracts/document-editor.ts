import { Editor, InputRule, Node, mergeAttributes, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import { contractPlaceholders, type ContractDocument } from '@clinks/domain/contracts';
import { unreachable } from '@clinks/domain/unreachable';
/** Everything the document toolbar can do; a new action does not compile until it has a label, icon and command. */
export const studioActions = [
	'paragraph',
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
] as const;
export type StudioAction = (typeof studioActions)[number];
/** The toolbar in groups: block style as one choice, then marks, alignment, lists and things to insert. */
export const blockStyles = ['paragraph', 'h1', 'h2', 'h3'] as const satisfies readonly StudioAction[];
export type BlockStyle = (typeof blockStyles)[number];
export const toolbarGroups = [
	['bold', 'italic', 'underline'],
	['left', 'center', 'right'],
	['bullet', 'number'],
] as const satisfies readonly (readonly StudioAction[])[];
export const insertActions = ['table', 'rule', 'break'] as const satisfies readonly StudioAction[];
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
		addInputRules() {
			// Typing «{{party.firstName}}» becomes the chip at once, like inserting it from the menu.
			if (name !== 'placeholder') return [];
			return [
				new InputRule({
					find: /\{\{\s*([\w.]+)\s*\}\}$/u,
					handler: ({ state, range, match }) => {
						const key = contractPlaceholders.find((value) => value === match[1]);
						if (key) state.tr.replaceWith(range.from, range.to, this.type.create({ key }));
						else return null;
					},
				}),
			];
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
			handleKeyDown: (view, event) => {
				// «/» opens the insert menu only where a word starts, so «und/oder» and dates stay typable.
				const { $from, empty } = view.state.selection;
				const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset);
				if (event.key === '/' && opts.slash && empty && (before === '' || /\s/u.test(before))) {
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
		case 'paragraph':
			return chain.setParagraph().run();
		case 'h1':
		case 'h2':
		case 'h3':
			return chain.setHeading({ level: headingLevel(action) }).run();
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
		default:
			return unreachable(action);
	}
}
const headingLevel = (style: 'h1' | 'h2' | 'h3') => (style === 'h1' ? 1 : style === 'h2' ? 2 : 3);
/** Whether an action is in effect at the cursor, for `aria-pressed` and the block-style choice. */
export function isStudioActionActive(editor: Editor, action: StudioAction): boolean {
	switch (action) {
		case 'paragraph':
			return editor.isActive('paragraph');
		case 'h1':
		case 'h2':
		case 'h3':
			return editor.isActive('heading', { level: headingLevel(action) });
		case 'bold':
		case 'italic':
		case 'underline':
			return editor.isActive(action);
		case 'left':
		case 'center':
		case 'right':
			return editor.isActive({ textAlign: action });
		case 'bullet':
			return editor.isActive('bulletList');
		case 'number':
			return editor.isActive('orderedList');
		case 'table':
		case 'rule':
		case 'break':
			return false;
		default:
			return unreachable(action);
	}
}
