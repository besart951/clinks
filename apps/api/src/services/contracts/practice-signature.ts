import type { Tx } from '@clinks/db/scope';
import { canonicalContractPayload, type ContractFieldValues } from '@clinks/domain/contracts';
import type { Caller } from '../context.ts';
import { conflict, invalid, listSigners, type ContractRow } from './common.ts';
import { type SignatureServices } from './sealing.ts';
import { finishSignature } from './workflow.ts';

export async function practiceSign(
	tx: Tx,
	services: SignatureServices,
	row: ContractRow,
	scope: { tenantId: string; userId: string },
	input: { roleKey: string; place: string; values: ContractFieldValues; useSavedSignature: boolean },
	caller: Caller,
) {
	const signer = (await listSigners(tx, row.id)).find(
		(s) => s.roleKey === input.roleKey && s.kind === 'practice' && s.userId === scope.userId,
	);
	if (!signer) throw invalid();
	const values = { ...input.values };
	if (input.useSavedSignature) {
		const saved = await tx
			.selectFrom('auth.userSavedSignatures')
			.select('signature')
			.where('userId', '=', scope.userId)
			.where('tenantId', '=', scope.tenantId)
			.executeTakeFirst();
		if (!saved) throw invalid();
		for (const f of row.fieldsSnapshot)
			if (f.roleKey === signer.roleKey && f.type === 'signature') values[f.id] = saved.signature;
	}
	if (signer.signedAt) {
		if (
			signer.place !== input.place ||
			canonicalContractPayload(values) !== canonicalContractPayload(signer.fieldValues)
		)
			throw conflict();
		return { signedAt: signer.signedAt.toISOString(), sealedPdfAvailable: row.status === 'signed' };
	}
	return finishSignature(tx, services, row, signer, values, input.place, caller, scope.userId);
}
