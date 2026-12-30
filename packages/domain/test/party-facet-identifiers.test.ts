import { describe, expect, it } from 'vitest';
import { validFacetIdentifier as valid } from '../src/contacts/party-facets.ts';

describe('optional Swiss facet identifiers', () => {
	it.each([
		['iban', 'CH93 0076 2011 6238 5295 7', 'CH93 0076 2011 6238 5295 8'],
		['iban', 'LI21 0881 0000 2324 013A A', 'DE89370400440532013000'],
		['vatNumber', 'CHE-123.456.789 MWST', 'CHE-123456789'],
		['vatNumber', 'CHE-123.456.789 TVA', 'CHE-123.456.789 VAT'],
		['vatNumber', 'CHE-123.456.789 IVA', 'DE-123.456.789'],
		['vatNumber', 'CHE-123.456.789', '123.456.789'],
		['glnNumber', '7601000000002', '7601000000008'],
		['zsrNumber', 'A123456', '123456A'],
	] as const)('validates %s including its empty state (%s)', (field, good, bad) => {
		expect(valid[field]('')).toBe(true);
		expect(valid[field](good)).toBe(true);
		expect(valid[field](bad)).toBe(false);
	});
});
