import assert from 'node:assert/strict';
import { it } from 'vitest';
import {
	bookingContractSigner,
	contractTextDocument,
	linkContractPlaceholders,
	resolveContractPlaceholders,
	activeSignersForOrder,
	canSealContract,
	computeContractStatus,
	validateSignerSubmission,
	internalSigningProvider,
	type ContractDocument,
	type ContractFieldDefinition,
	type ContractSignerRole,
} from '../src/contracts/contracts.ts';
import { newId, type ContractId } from '../src/shared/ids.ts';
it('accepts only templates a booking patient can sign alone, ignoring optional signers', () => {
	const patient: ContractSignerRole = { key: 'patient', kind: 'external', label: 'Patient', required: true, order: 1 };
	const practice: ContractSignerRole = { key: 'practice', kind: 'practice', label: 'Praxis', required: true, order: 2 };
	assert.equal(bookingContractSigner([]), null);
	assert.equal(bookingContractSigner([practice]), null);
	assert.equal(bookingContractSigner([patient, practice]), null);
	assert.equal(bookingContractSigner([patient, { ...patient, key: 'guardian' }]), null);
	assert.equal(bookingContractSigner([patient, { ...practice, required: false }]), patient);
});

it('freezes nested placeholder text while preserving field identifiers and unknown literals', () => {
	// Text with braces as an API client may send it (not linked into chips).
	const original: ContractDocument = {
		type: 'doc',
		content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hallo {{party.firstName}}, {{unknown}}.' }] }],
	};
	original.content!.push({
		type: 'paragraph',
		content: [
			{ type: 'placeholder', attrs: { key: 'issuer.name' } },
			{ type: 'contractField', attrs: { id: '{{issuer.name}}' } },
		],
	});
	const output = resolveContractPlaceholders(original, { 'party.firstName': 'Renée', 'issuer.name': '<A & B>' });
	assert.equal(output.content?.[0].content?.[0].text, 'Hallo Renée, {{unknown}}.');
	assert.equal(output.content?.[1].content?.[0].text, '<A & B>');
	assert.deepEqual(output.content?.[1].content?.[1].attrs, { id: '{{issuer.name}}' });
	assert.equal(original.content?.[1].content?.[0].type, 'placeholder');
});
it('groups recipients into parallel or sequential stages and seals only with all required signatures', () => {
	const a = { status: 'pending', required: true, signingOrder: 1 } as const;
	const b = { status: 'waiting', required: true, signingOrder: 2 } as const;
	const optional = { status: 'waiting', required: false, signingOrder: 1 } as const;
	assert.deepEqual(activeSignersForOrder([a, b], 'parallel'), [a, b]);
	assert.deepEqual(activeSignersForOrder([a, b], 'sequential'), [a]);
	const signed = { ...a, status: 'signed' } as const;
	assert.deepEqual(activeSignersForOrder([signed, optional, b], 'sequential'), [optional, b]);
	assert.equal(computeContractStatus([signed, b]), 'partially_signed');
	assert.equal(canSealContract([signed, optional]), true);
	assert.equal(canSealContract([]), false);
	assert.equal(computeContractStatus([signed, { ...b, status: 'declined' }]), 'declined');
});
it('checks the values and ownership of every submitted field', () => {
	const fields: ContractFieldDefinition[] = ['signature', 'date', 'checkbox', 'place'].map((type, index) => ({
		id: 'f' + index,
		type: type as ContractFieldDefinition['type'],
		roleKey: 'patient',
		label: type,
		required: true,
	}));
	fields.push({ ...fields[0], id: 'other', roleKey: 'staff' });
	const payload = { f0: { kind: 'typed', name: 'Léa' }, f1: '2028-02-29', f2: true, f3: 'Zürich' } as const;
	assert.deepEqual(validateSignerSubmission(fields, 'patient', payload), []);
	assert.deepEqual(
		validateSignerSubmission(fields, 'patient', {
			...payload,
			f0: { kind: 'drawn', strokes: [[{ x: 0, y: 0 }]] },
			f1: '2027-02-29',
			f2: false,
			other: 'wrong',
		}),
		['other', 'f0', 'f1', 'f2'],
	);
	assert.deepEqual(validateSignerSubmission(fields, 'patient', {}), ['f0', 'f1', 'f2', 'f3']);
});
it('binds internal signing evidence and sealed bytes to the requested contract', async () => {
	const id = newId<ContractId>();
	const { reference } = await internalSigningProvider.prepareSigning(id);
	const evidence = { contractId: id, completed: true, sealedPdf: new Uint8Array([1, 2]) };
	assert.equal(await internalSigningProvider.verifyCompletion(reference, evidence), true);
	assert.equal(await internalSigningProvider.fetchSealedDocument('other', evidence), null);
	assert.equal(await internalSigningProvider.verifyCompletion(reference, { ...evidence, completed: false }), false);
	const result = await internalSigningProvider.fetchSealedDocument(reference, evidence);
	assert.deepEqual(result, evidence.sealedPdf);
	assert.notEqual(result, evidence.sealedPdf);
});

it('turns typed placeholders into named chips and leaves unknown ones as text', () => {
	const doc = linkContractPlaceholders({
		type: 'doc',
		content: [
			{
				type: 'paragraph',
				content: [
					{
						type: 'text',
						text: 'Hallo {{ party.firstName }}, {{unknown}} aus {{practice.name}}',
						marks: [{ type: 'bold' }],
					},
				],
			},
		],
	});
	assert.deepEqual(doc.content?.[0].content, [
		{ type: 'text', text: 'Hallo ', marks: [{ type: 'bold' }] },
		{ type: 'placeholder', attrs: { key: 'party.firstName' }, marks: [{ type: 'bold' }] },
		{ type: 'text', text: ', {{unknown}} aus ', marks: [{ type: 'bold' }] },
		{ type: 'placeholder', attrs: { key: 'practice.name' }, marks: [{ type: 'bold' }] },
	]);
	// Starter texts are linked too.
	assert.deepEqual(contractTextDocument('Datum: {{issue.date}}').content?.[0].content?.[1], {
		type: 'placeholder',
		attrs: { key: 'issue.date' },
	});
});
