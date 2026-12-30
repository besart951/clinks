import assert from 'node:assert/strict';
import { it } from 'vitest';
import { contractStarterTemplates as templates } from '../src/contracts/contract-starters.ts';
import {
	bookingContractSigner,
	completeContractTerms,
	contractTerms,
	contractTextDocument,
	requiredContractTerms,
	resolveContractPlaceholders,
} from '../src/contracts/contracts.ts';
it('ships matched localized editions with usable roles and linked, resolvable terms', () => {
	assert.equal(new Set(templates.map((t) => t.key + ':' + t.locale)).size, templates.length);
	for (const scope of ['spitex', 'physio', 'hr']) {
		const drafts = templates.filter((t) => t.scope === scope && t.locale === 'de-CH');
		assert.equal(drafts.length, scope === 'hr' ? 10 : 17);
		assert.equal(drafts.filter((t) => t.recommended).length, 2);
	}
	const used = new Set<string>();
	for (const t of templates) {
		const en = templates.find((r) => r.key === t.key && r.locale === 'en-US')!;
		const keys = requiredContractTerms(t.documentJson);
		assert.deepEqual(keys, requiredContractTerms(en.documentJson), t.key);
		assert.doesNotMatch(JSON.stringify(t.documentJson), /\{\{|ß/u);
		const values = Object.fromEntries(keys.map((k) => [k, '35']));
		assert.ok(completeContractTerms(t.documentJson, values));
		assert.equal(completeContractTerms(t.documentJson), keys.length === 0);
		for (const k of keys) used.add(k);
		const resolved = resolveContractPlaceholders(t.documentJson, {
			...values,
			'party.firstName': 'Jana',
			'party.lastName': 'Test',
			'practice.name': 'Praxis',
			'issue.date': '01.01.2027',
		});
		assert.doesNotMatch(JSON.stringify(resolved), /"placeholder"/);
		assert.match(JSON.stringify(resolved), /Jana/);
		for (const r of t.signerRoles)
			assert.ok(t.fields.some((f) => f.required && f.roleKey === r.key && f.type === 'signature'));
		if (t.scope === 'physio')
			assert.equal(!!bookingContractSigner(t.signerRoles, t.documentJson), t.key === 'physio-treatment-v2');
	}
	assert.deepEqual(used, new Set(contractTerms));
});
it('deduplicates manual fields and rejects omissions, unresolved text, invalid numbers and unrelated inputs', () => {
	const doc = contractTextDocument('{{ terms.price }} {{terms.price}} {{booking.cancellationHours}}');
	assert.deepEqual(requiredContractTerms(doc), ['terms.price', 'booking.cancellationHours']);
	const valid = { 'terms.price': 'CHF 120', 'booking.cancellationHours': '0' };
	assert.ok(completeContractTerms(doc, valid));
	for (const invalid of [
		{ 'terms.price': '  ' },
		{ 'terms.price': '{{terms.price}}' },
		{ 'booking.cancellationHours': '169' },
		{ 'terms.schedule': 'extra' },
	]) {
		assert.ok(!completeContractTerms(doc, { ...valid, ...invalid }));
	}
});
