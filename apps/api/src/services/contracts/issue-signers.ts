import type { IssueContract } from '@clinks/contracts/contracts';
import type { Tx } from '@clinks/db/scope';
import { matchContractSigners, resolveContractSigners, type ContractSignerRole } from '@clinks/domain/contracts';
import { uuid } from '../../crypto.ts';
import { issueLink } from '../auth/one-time.ts';
import type { WithSecrets } from '../context.ts';
import type { ContractRow } from './common.ts';
import { invalid, tokenFor } from './common.ts';

export async function resolveSigners(
	tx: Tx,
	tenantId: string,
	roles: readonly ContractSignerRole[],
	requireOtp: boolean,
	{ signers, delivery }: Pick<IssueContract, 'signers' | 'delivery'>,
) {
	const assignments = matchContractSigners(roles, signers, requireOtp || delivery === 'email');
	if (!assignments) throw invalid();
	const users = signers.flatMap((s) => (s.userId ? [s.userId] : []));
	const parties = signers.flatMap((s) => (s.partyId ? [s.partyId] : []));
	const members = users.length
		? await tx
				.selectFrom('memberships as m')
				.innerJoin('users as u', 'm.userId', 'u.id')
				.select(['m.userId', 'u.email'])
				.where('m.tenantId', '=', tenantId)
				.where('m.status', '=', 'active')
				.where('m.userId', 'in', users)
				.execute()
		: [];
	const visible = parties.length
		? await tx.selectFrom('parties').select('id').where('tenantId', '=', tenantId).where('id', 'in', parties).execute()
		: [];
	const resolved = resolveContractSigners(
		assignments,
		new Map(members.map((m) => [m.userId, m.email])),
		new Set(visible.map((p) => p.id)),
	);
	if (!resolved) throw invalid();
	return resolved;
}

export async function insertSigners(
	tx: Tx,
	services: WithSecrets<'deriveToken'>,
	row: ContractRow,
	signers: Awaited<ReturnType<typeof resolveSigners>>,
	delivery: IssueContract['delivery'],
	now: Date,
) {
	for (const { role, signer, email } of signers) {
		const id = uuid();
		await tx
			.insertInto('contractSigners')
			.values({
				id,
				tenantId: row.tenantId,
				contractId: row.id,
				roleKey: role.key,
				roleLabel: role.label,
				kind: role.kind,
				signingOrder: role.order,
				required: role.required,
				partyId: signer.partyId ?? null,
				userId: signer.userId ?? null,
				signerName: signer.signerName,
				signerEmail: email,
				status: 'waiting',
				delivery,
			})
			.execute();
		if (role.kind === 'external')
			await issueLink(
				tx,
				{ purpose: 'contract_sign', tenantId: row.tenantId, contractSignerId: id, now, expiresAt: row.expiresAt },
				tokenFor(services, id),
			);
	}
}
