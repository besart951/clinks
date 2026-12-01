import { createHash } from 'node:crypto';
import type { Tx } from '@clinks/db/scope';
import type { ContractCreate } from '@clinks/contracts/physio-contracts';
import { uuid } from '../crypto.ts';
import { ApiError } from '../errors.ts';
import type { MemberScope } from './permissions.ts';

/** A unique insert serializes concurrent creates. Rolls back with the template, token and audit. */
export async function reserveContractCreation(
	tx: Tx,
	scope: MemberScope,
	input: ContractCreate,
	target: { operation: 'issue'; partyId: string } | { operation: 'template' },
) {
	const { operation } = target;
	const payloadHash = createHash('sha256')
		.update(JSON.stringify([operation === 'issue' ? target.partyId.toLowerCase() : null, input.title, input.body]))
		.digest();
	const request = { ...scope, operation, requestId: input.requestId };
	const inserted = await tx
		.insertInto('auth.physioContractRequests')
		.values({ id: uuid(), ...request, payloadHash })
		.onConflict((oc) => oc.columns(['tenantId', 'userId', 'operation', 'requestId']).doNothing())
		.returning('id')
		.executeTakeFirst();
	if (inserted) return { id: inserted.id, replay: false };
	const original = await tx
		.selectFrom('auth.physioContractRequests')
		.select(['id', 'payloadHash'])
		.where('tenantId', '=', scope.tenantId)
		.where('userId', '=', scope.userId)
		.where('operation', '=', operation)
		.where('requestId', '=', input.requestId)
		.executeTakeFirstOrThrow();
	if (!payloadHash.equals(original.payloadHash)) throw new ApiError(409, 'error.conflict');
	return { id: original.id, replay: true };
}
