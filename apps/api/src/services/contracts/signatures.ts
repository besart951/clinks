import type { Tx } from '@clinks/db/scope';
import type { MemberScope } from '../permissions.ts';
import { validateSignerSubmission, type TypedSignature, type VectorSignatureStrokes } from '@clinks/domain/contracts';
import type { AccessClaims } from '../../tokens.ts';
import type { Services } from '../context.ts';
import { workspace, invalid } from './common.ts';
async function getSavedSignature(tx: Tx, scope: MemberScope) {
	const row = await tx
		.selectFrom('auth.userSavedSignatures')
		.select('signature')
		.where('tenantId', '=', scope.tenantId)
		.where('userId', '=', scope.userId)
		.executeTakeFirst();
	return { signature: row?.signature ?? null };
}
async function saveSignature(
	tx: Tx,
	scope: MemberScope,
	signature: TypedSignature | VectorSignatureStrokes,
	now: Date,
) {
	if (
		validateSignerSubmission([{ id: 'signature', type: 'signature', roleKey: 'me', label: '', required: true }], 'me', {
			signature,
		}).length
	)
		throw invalid();
	await tx
		.insertInto('auth.userSavedSignatures')
		.values({ ...scope, signature })
		.onConflict((oc) => oc.columns(['tenantId', 'userId']).doUpdateSet({ signature, updatedAt: now }))
		.execute();
}

export function signatures(services: Pick<Services, 'db' | 'now'>) {
	return {
		read(claims: AccessClaims) {
			return workspace(services, claims, getSavedSignature);
		},
		save(claims: AccessClaims, signature: TypedSignature | VectorSignatureStrokes) {
			return workspace(services, claims, (tx, scope) => saveSignature(tx, scope, signature, services.now()));
		},
		remove(claims: AccessClaims) {
			return workspace(services, claims, (tx, scope) =>
				tx
					.deleteFrom('auth.userSavedSignatures')
					.where('userId', '=', scope.userId)
					.where('tenantId', '=', scope.tenantId)
					.execute(),
			);
		},
	};
}
