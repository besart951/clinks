import { describe, expect, it } from 'vitest';
import type { ContractDocument } from '@clinks/domain/contracts';
import { previewLines } from '../src/lib/features/contracts/template-preview';

const text = (value: string) => ({ type: 'text', text: value });
const doc = (content: unknown[]) => ({ type: 'doc', content }) as unknown as ContractDocument;

describe('template preview', () => {
	it('lists the first blocks in reading order and marks headings', () => {
		const lines = previewLines(
			doc([
				{ type: 'heading', content: [text('Behandlungsvertrag')] },
				{ type: 'paragraph', content: [text('zwischen {{practice.name}} und '), { type: 'placeholder' }] },
				{
					type: 'bulletList',
					content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('Punkt 1')] }] }],
				},
				{ type: 'paragraph' },
				{ type: 'paragraph', content: [text('{{party.firstName}} {{party.lastName}}')] },
			]),
		);
		expect(lines).toEqual([
			{ text: 'Behandlungsvertrag', heading: true },
			{ text: 'zwischen … und …', heading: false },
			{ text: 'Punkt 1', heading: false },
		]);
	});

	it('stops at the limit and takes a missing document as empty', () => {
		const many = doc(
			Array.from({ length: 30 }, (_, index) => ({ type: 'paragraph', content: [text(`Zeile ${index}`)] })),
		);
		expect(previewLines(many, 4)).toHaveLength(4);
		expect(previewLines(null)).toEqual([]);
	});
});
