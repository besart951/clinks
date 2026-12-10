import { describe, expect, it } from 'vitest';
import { downloadName } from '../src/lib/platform/save-file.ts';

describe('download names', () => {
	it('writes out umlauts and drops other non-ASCII characters browsers would refuse', () => {
		expect(downloadName('Rückforderungsbeleg 2026-0042.pdf')).toBe('Rueckforderungsbeleg 2026-0042.pdf');
		expect(downloadName('Einsätze Größe.xlsx')).toBe('Einsaetze Groesse.xlsx');
		expect(downloadName('Café – Plan.pdf')).toBe('Cafe - Plan.pdf');
		expect(downloadName('2026-0042.pdf')).toBe('2026-0042.pdf');
	});
});
