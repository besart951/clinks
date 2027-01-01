import { describe, expect, it } from 'vitest';
import { contactsFromCsv, parseCsv } from '../src/lib/features/contacts/csv';
import { uniqueReferrers } from '../src/lib/features/contacts/referrer-import';

describe('referrer CSV', () => {
	it('reads identifiers and skips repeated rows, including formatted ZSR numbers', () => {
		const { drafts } = contactsFromCsv(
			parseCsv(
				[
					'Vorname;Nachname;Ort;GLN;ZSR;Institution;Fachrichtung',
					'Alex;Beispiel;Bern;7601002117111;N 7372.01;Praxis Beispiel;Allgemeinmedizin',
					'Alexander;Beispiel;Bern;;;Praxis Beispiel;',
					'Andere;Person;Zürich;;N737201;;',
					'Lina;Muster;Basel;;;;',
				].join('\n'),
			),
		);
		expect(drafts[0].referrer).toEqual({
			glnNumber: '7601002117111',
			zsrNumber: 'N 7372.01',
			institution: 'Praxis Beispiel',
			specialty: 'Allgemeinmedizin',
		});
		expect(uniqueReferrers(drafts, []).map((draft) => draft.lastName)).toEqual(['Beispiel', 'Beispiel', 'Muster']);
	});
});
