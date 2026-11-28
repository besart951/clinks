import { expect, it } from 'vitest';
import { createOptionSearch } from '../src/lib/components/common/option-search';
const options = [
	{ value: '1', label: 'Anna Müller', detail: 'Zürich' },
	{ value: '2', label: 'Anna Müller', detail: 'Bern' },
	{ value: '3', label: 'Annette Moser' },
];
const search = createOptionSearch(options);
it('matches name fragments in either order, Swiss spellings, typos and distinguishing details', () => {
	for (const query of ['mül an', 'an mül', 'Muller', 'Mueller', 'Mueler', 'Mülelr'])
		expect(search(query).map((o) => o.value)).toEqual(['1', '2']);
	expect(search('Müller bern')).toEqual([options[1]]);
	expect(search('zz')).toEqual([]);
	expect(search('')).toEqual(options);
});
