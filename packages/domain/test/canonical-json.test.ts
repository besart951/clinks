import { expect, it } from 'vitest';
import { canonicalJson } from '../src/shared/canonical-json.ts';
import { canonicalContractPayload } from '../src/contracts/contracts.ts';
it('compares JSON records independently of field order without sorting lists', () => {
	const details = {
		title: 'Knie',
		entries: [
			{ order: 1, label: 'A' },
			{ label: 'B', order: 2 },
		],
	};
	const equivalent = {
		entries: [
			{ order: 1, label: 'A' },
			{ order: 2, label: 'B' },
		],
		title: 'Knie',
	};
	expect(canonicalJson(details)).toBe(canonicalJson(equivalent));
	expect(canonicalJson({ ...details, entries: details.entries.toReversed() })).not.toBe(canonicalJson(details));
	expect(canonicalContractPayload(details)).toBe(
		'{"entries":[{"label":"A","order":1},{"label":"B","order":2}],"title":"Knie"}',
	);
});
