import { afterEach, expect, it, vi } from 'vitest';
import { newId } from '@clinks/domain/ids';
import { contractTextDocument, type ContractScope } from '@clinks/domain/contracts';
import { demoTemplates } from '../src/lib/demo/contracts/templates.ts';
import { demoRecords } from '../src/lib/demo/contracts/records.ts';
import type { IssueRequest } from '../src/lib/data/contracts/repositories.ts';
import { setup } from './support/demo.ts';

afterEach(() => {
	vi.unstubAllGlobals();
});

async function fixture(scope: ContractScope = 'general') {
	vi.stubGlobal('location', new URL('http://localhost:5176/'));
	const env = setup();
	const member = env.as('besi@stille.ch', 'Stille Physio');
	const tenantId = env.contracts.caller().tenantId;
	const party = env.db.table('parties').find((p) => p.tenantId === tenantId && !p.archived)!;
	const other = env.db.table('parties').find((p) => p.tenantId !== tenantId)!;
	const templates = demoTemplates(env.contracts, () => undefined);
	const records = demoRecords(env.contracts);
	const template = await templates.create({
		requestId: newId(),
		scope,
		kind: 'editor',
		title: 'Auftrag',
		description: '',
		locale: 'de-CH',
		signingOrder: 'parallel',
		requireOtp: false,
		defaultExpiryHours: 72,
		allowRecipientDecline: true,
	});
	await templates.version(template.id, {
		requestId: newId(),
		documentJson: contractTextDocument('Auftrag für {{party.lastName}}'),
		signerRoles: [
			{ key: 'client', label: 'Klient', kind: 'external', required: true, order: 1 },
			{ key: 'team', label: 'Team', kind: 'practice', required: false, order: 2 },
		],
		fields: [{ id: 'sign', type: 'signature', roleKey: 'client', label: 'Unterschrift', required: true }],
	});
	const client = { roleKey: 'client', signerName: 'Name', partyId: party.id };
	const team = { roleKey: 'team', signerName: 'Team' };
	const request: IssueRequest = {
		requestId: newId(),
		templateId: template.id,
		partyId: party.id,
		delivery: 'link',
		linkDocument: false,
		signers: [client],
	};
	return { request, client, team, records, member, other };
}

it('rejects ambiguous roles, invalid identities and other tenants before storing a contract or a receipt', async () => {
	const { client, team, request, member, records, other } = await fixture();
	for (const signers of [
		[client, client],
		[client, { ...client, roleKey: 'unknown' }],
		[{ ...client, userId: member.id }],
		[client, team],
		[client, { ...team, userId: newId<string>() }],
		[{ ...client, partyId: other.id }],
	]) {
		await expect(records.issue({ ...request, signers })).rejects.toMatchObject({ code: 'validation' });
	}
	expect(await records.list({})).toHaveLength(0);
	const input = { ...request, signers: [{ ...team, userId: member.id, signerEmail: 'wrong@example.ch' }, client] };
	const issued = await records.issue(input);
	expect(await records.issue(input)).toEqual(issued);
	const contract = await records.get(issued.id);
	expect(contract.signers.map((s) => [s.roleKey, s.signerEmail])).toEqual([
		['client', null],
		['team', member.email],
	]);
	expect(issued.links.map((l) => l.roleKey)).toEqual(['client']);
	expect(await records.list({})).toHaveLength(1);
});

it('keeps clinical contracts out of shared documents', async () => {
	const { request, records } = await fixture('physio');
	await expect(records.issue({ ...request, linkDocument: true })).rejects.toMatchObject({ code: 'validation' });
	expect(await records.list({})).toHaveLength(0);
});
