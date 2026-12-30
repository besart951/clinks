import { expect, it } from 'vitest';
import {
	matchContractSigners,
	resolveContractSigners,
	validContractIssueOptions,
	type ContractSignerRole,
} from '../src/contracts/contracts.ts';

const client: ContractSignerRole = { key: 'client', label: 'Client', kind: 'external', order: 1, required: true };
const team: ContractSignerRole = { key: 'team', label: 'Team', kind: 'practice', order: 2, required: false };
const roles = [client, team];
const guest = { roleKey: client.key, partyId: 'party' };
const staff = { roleKey: team.key, userId: 'member', signerEmail: 'wrong@example.ch' };

it('orders assignments by the template and accepts omitted optional roles', () => {
	expect(matchContractSigners(roles, [staff, guest], false)).toEqual([
		{ role: client, signer: guest },
		{ role: team, signer: staff },
	]);
	expect(matchContractSigners(roles, [guest], false)).toEqual([{ role: client, signer: guest }]);
});

it('rejects missing, repeated, unknown and misidentified roles', () => {
	for (const signers of [
		[guest, guest],
		[staff],
		[guest, { roleKey: 'unknown' }],
		[guest, { roleKey: team.key }],
		[{ ...guest, userId: 'member' }],
	]) {
		expect(matchContractSigners(roles, signers, false)).toBeNull();
	}
	expect(matchContractSigners(roles, [guest], true)).toBeNull();
	expect(matchContractSigners(roles, [{ ...guest, signerEmail: 'guest@example.ch' }], true)).toHaveLength(1);
});

it('requires visible identities and uses the member email from the membership', () => {
	const assignments = matchContractSigners(roles, [guest, staff], false)!;
	const members = new Map([['member', 'staff@example.ch']]);
	const parties = new Set(['party']);
	expect(resolveContractSigners(assignments, new Map(), parties)).toBeNull();
	expect(resolveContractSigners(assignments, members, new Set())).toBeNull();
	expect(resolveContractSigners(assignments, members, parties)?.map((a) => a.email)).toEqual([
		null,
		'staff@example.ch',
	]);
});

it('allows overrides only for editor documents and never links clinical contracts to shared files', () => {
	for (const scope of ['physio', 'spitex'] as const)
		expect(validContractIssueOptions({ scope, kind: 'editor' }, { linkDocument: true })).toBe(false);
	const input = { linkDocument: true, documentJsonOverride: { type: 'doc' } as const };
	expect(validContractIssueOptions({ scope: 'general', kind: 'pdf_overlay' }, input)).toBe(false);
	expect(validContractIssueOptions({ scope: 'general', kind: 'editor' }, input)).toBe(true);
});
