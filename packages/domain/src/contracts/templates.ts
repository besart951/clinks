import type {
	ContractDocument,
	ContractDocumentNode,
	ContractFieldDefinition,
	ContractTemplate,
	ContractTemplateKind,
} from './model.ts';

type Settings = Pick<
	ContractTemplate,
	| 'title'
	| 'description'
	| 'locale'
	| 'signingOrder'
	| 'requireOtp'
	| 'defaultExpiryHours'
	| 'allowRecipientDecline'
	| 'archived'
>;
type Revision = { revision: number };

/** Only the same edit may be replayed against the immediately following revision. */
export function templateEdit(current: Settings & Revision, patch: Partial<Settings> & Revision) {
	const { revision, ...changes } = patch;
	let unchanged = true;
	for (const key of Object.keys(changes) as (keyof Settings)[]) {
		if (changes[key] === undefined) delete changes[key];
		else if (changes[key] !== current[key]) unchanged = false;
	}
	if (unchanged && (revision === current.revision || revision + 1 === current.revision))
		return { kind: 'unchanged' } as const;
	if (revision !== current.revision) return { kind: 'conflict' } as const;
	return { kind: 'update', values: { ...changes, revision: revision + 1 } } as const;
}

interface VersionLayout {
	documentJson: ContractDocument | null;
	fields: readonly ContractFieldDefinition[];
}

/** Editor fields can also be left unplaced and rendered at the end. Every inline
 * reference must resolve. PDF fields must all belong to an actual base page. */
export function acceptsVersion(kind: ContractTemplateKind, input: VersionLayout, basePages: number | null) {
	if (kind === 'pdf_overlay') {
		return (
			input.documentJson === null &&
			basePages !== null &&
			Number.isInteger(basePages) &&
			basePages > 0 &&
			input.fields.every(
				({ overlay }) =>
					overlay !== undefined &&
					Number.isInteger(overlay.pageIndex) &&
					overlay.pageIndex >= 0 &&
					overlay.pageIndex < basePages,
			)
		);
	}
	if (!input.documentJson || basePages !== null || input.fields.some((field) => field.overlay)) return false;
	const known = new Set(input.fields.map((field) => field.id));
	const pending: ContractDocumentNode[] = [input.documentJson];
	while (pending.length) {
		const node = pending.pop()!;
		if (node.type === 'contractField' && (typeof node.attrs?.id !== 'string' || !known.has(node.attrs.id)))
			return false;
		if (node.content) pending.push(...node.content);
	}
	return true;
}
