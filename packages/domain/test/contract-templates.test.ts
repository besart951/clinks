import { it, expect } from 'vitest';
import { acceptsVersion, canonicalContractPayload, templateEdit } from '../src/contracts/contracts.ts';
import { contractStarterTemplates, missingStarters, starterKey } from '../src/contracts/contract-starters.ts';

it('accepts a retry only if the current settings match at most one revision later', () => {
	const current = {
		revision: 4,
		title: 'Entwurf',
		description: 'Details',
		locale: 'en-US',
		signingOrder: 'sequential',
		requireOtp: true,
		defaultExpiryHours: 48,
		allowRecipientDecline: false,
		archived: false,
	} as const;
	const patch = { title: 'Entwurf', revision: 3 };
	expect(templateEdit(current, patch).kind).toBe('unchanged');
	expect(templateEdit(current, { ...patch, title: 'Neu' }).kind).toBe('conflict');
	for (const revision of [2, 5]) expect(templateEdit(current, { ...patch, revision }).kind).toBe('conflict');
	expect(templateEdit(current, { revision: 4, description: '', requireOtp: false, title: undefined })).toEqual({
		kind: 'update',
		values: { revision: 5, description: '', requireOtp: false },
	});
});

it('resolves nested editor fields, permits appended fields and validates every PDF page', () => {
	for (const template of contractStarterTemplates) expect(acceptsVersion('editor', template, null)).toBe(true);
	const field = contractStarterTemplates[0]!.fields[0]!;
	const editor = (id: string) => ({
		documentJson: {
			type: 'doc' as const,
			content: [{ type: 'paragraph', content: [{ type: 'contractField', attrs: { id } }] }],
		},
		fields: [field],
	});
	expect(acceptsVersion('editor', editor(field.id), null)).toBe(true);
	expect(acceptsVersion('editor', editor('missing'), null)).toBe(false);
	expect(acceptsVersion('pdf_overlay', editor(field.id), 1)).toBe(false);
	const page = (pageIndex: number) => ({
		...field,
		overlay: { pageIndex, xPct: 0, yPct: 0, widthPct: 20, heightPct: 12 },
	});
	const overlay = { documentJson: null, fields: [page(0), page(1)] };
	expect(acceptsVersion('pdf_overlay', overlay, 2)).toBe(true);
	for (const count of [null, 0, 1, 1.5]) expect(acceptsVersion('pdf_overlay', overlay, count)).toBe(false);
	for (const invalid of [field, page(-1), page(0.5)])
		expect(acceptsVersion('pdf_overlay', { ...overlay, fields: [invalid] }, 2)).toBe(false);
	expect(acceptsVersion('editor', { ...editor(field.id), fields: overlay.fields }, null)).toBe(false);
});

it('only proposes writable, selected starter editions that were never installed', () => {
	const target = contractStarterTemplates.find((t) => t.locale === 'de-CH' && t.scope === 'hr')!;
	const selection = { locale: target.locale, keys: [target.key, target.key, 'unknown'] };
	expect(missingStarters(new Set(), (s) => s === 'hr', selection)).toEqual([target]);
	expect(missingStarters(new Set([starterKey(target)]), () => true, selection)).toEqual([]);
	expect(missingStarters(new Set(), (s) => s !== 'hr', selection)).toEqual([]);
});

it('normalises object key order and preserves field order in contract requests', () => {
	const fields = [
		{ key: 'a', attrs: { z: 1, a: true } },
		{ key: 'b', attrs: { z: 3, a: false } },
	];
	const snapshot = JSON.stringify(fields);
	expect(canonicalContractPayload(fields)).toBe(
		'[{"attrs":{"a":true,"z":1},"key":"a"},{"attrs":{"a":false,"z":3},"key":"b"}]',
	);
	expect(canonicalContractPayload(fields.toReversed())).not.toBe(canonicalContractPayload(fields));
	expect(JSON.stringify(fields)).toBe(snapshot);
});
