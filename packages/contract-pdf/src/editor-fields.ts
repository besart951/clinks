import type { ContractFieldDefinition } from '@clinks/domain/contracts';
import type { ContractEditorPdfInput } from './model.ts';
import type { PageFlow } from './page-flow.ts';
import { paintField } from './fields.ts';
import { wrap } from './typography.ts';

type FieldInput = Pick<ContractEditorPdfInput, 'fields' | 'values' | 'roleLabels' | 'draft'>;

/** Place inline fields where requested, then add fields without a location at the end. */
export class EditorFields {
	readonly #flow: PageFlow;
	readonly #input: FieldInput;
	readonly #fields: Map<string, ContractFieldDefinition>;
	readonly #seen = new Set<string>();

	constructor(flow: PageFlow, input: FieldInput) {
		this.#flow = flow;
		this.#input = input;
		this.#fields = new Map(input.fields.map((field) => [field.id, field]));
	}

	draw(id: string, indent: number) {
		const field = this.#fields.get(id);
		if (!field) throw new Error('error.ws.contract_field_overflow');
		const flow = this.#flow;
		this.#seen.add(id);
		const width = flow.contentWidth - indent;
		const value = this.#input.values?.[id];
		const minimum = field.type === 'signature' ? 68 : 24;
		const height =
			typeof value === 'string'
				? Math.max(minimum, wrap([{ text: value, font: flow.fonts.regular }], 11, width - 8).length * 14 + 5)
				: minimum;
		const spaceAfter = 8;
		flow.paragraph([{ text: field.label, font: flow.fonts.bold }], 9, indent, 'left', height + spaceAfter);
		paintField(
			flow.page,
			{ x: flow.margin + indent, y: flow.y - height, width, height },
			field,
			this.#input,
			flow.fonts,
		);
		flow.y -= height + spaceAfter;
	}

	appendRemaining() {
		for (const field of this.#input.fields) if (!this.#seen.has(field.id)) this.draw(field.id, 0);
	}
}
