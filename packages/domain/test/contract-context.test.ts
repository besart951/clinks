import { expect, it } from 'vitest';
import { contractSnapshot, contractValues } from '../src/contracts/context.ts';
import { newId } from '../src/shared/ids.ts';
import { contractTextDocument } from '../src/contracts/text.ts';
import { personAggregate } from './support/party.ts';

const aggregate = personAggregate(newId(), newId(), 'Elena', 'Meier', 'meier@example.ch');
aggregate.facets.patient = {
	...aggregate.party,
	id: newId(),
	partyId: aggregate.party.id,
	ahvNumber: 'patient',
	insuranceNumber: '',
	billingMode: null,
	referralNote: '',
};
const tenant = {
	name: 'Praxis',
	address: { street: 'Weg', houseNumber: '4', zip: '3000', city: 'Bern' },
	locale: 'de-CH',
	vatNumber: '',
	invoiceSettings: { replyTo: 'reply@example.ch' },
};
const context = { tenant, aggregate, insurerName: 'Kasse', now: new Date('2026-12-31T23:30:00Z') };

it('projects health placeholders only for the matching contract and uses Zurich local dates', () => {
	const { values } = contractValues({
		...context,
		scope: 'physio',
		issuer: { firstName: 'Mia', lastName: 'Frei' },
		senderAddress: 'info@example.ch',
	});
	expect(values).toMatchObject({
		'party.ahv': 'patient',
		'party.insurer': 'Kasse',
		'party.email': 'meier@example.ch',
		'practice.email': 'info@example.ch',
		'practice.address': 'Weg 4, 3000 Bern',
		'issuer.name': 'Mia Frei',
	});
	expect(values['issue.date']).toContain('2027');
	expect(contractValues({ ...context, scope: 'spitex' }).values['party.ahv']).toBeUndefined();
	const general = contractValues({ ...context, scope: 'general' }).values;
	expect(general['party.ahv']).toBeUndefined();
	expect(general['party.insurer']).toBeUndefined();
	expect(general['practice.email']).toBe('reply@example.ch');
	expect(general['issuer.name']).toBe('Praxis');
});

it('snapshots party and practice names with resolved terms without changing the source', () => {
	const values = contractValues({ ...context, scope: 'general' });
	const source = contractTextDocument('Frist {{terms.duration}}');
	const doc = contractSnapshot(source, values, { 'terms.duration': '10 Tage' });
	expect(doc?.attrs).toMatchObject({ patientName: 'Elena Meier', practiceName: 'Praxis' });
	expect(JSON.stringify(doc)).toContain('10 Tage');
	expect(JSON.stringify(source)).toContain('terms.duration');
	expect(contractSnapshot(null, values)).toBeNull();
});
