import type { Tx } from '@clinks/db/scope';
import {
	activeSignersForOrder,
	canonicalContractPayload,
	canSealContract,
	computeContractStatus,
	validateSignerSubmission,
	type ContractFieldValues,
} from '@clinks/domain/contracts';
import type { Caller, Services } from '../context.ts';
import {
	auditEvent,
	conflict,
	digest,
	invalid,
	listSigners,
	requireOpen,
	type ContractRow,
	type SignerRow,
} from './common.ts';
import type { ContractMailServices } from './mail.ts';
import { contractMail, externalDelivery } from './mail.ts';
import { seal, type SignatureServices } from './sealing.ts';

export async function activateSigners(
	tx: Tx,
	services: Pick<Services, 'now'> & ContractMailServices,
	row: ContractRow,
) {
	for (const s of activeSignersForOrder(await listSigners(tx, row.id), row.signingOrder)) {
		if (s.status === 'pending') continue;
		await tx
			.updateTable('contractSigners')
			.set({ status: 'pending', updatedAt: services.now() })
			.where('id', '=', s.id)
			.execute();
		if (s.kind === 'external') {
			const now = services.now();
			if (externalDelivery(s) && (await contractMail(tx, services, row, s.signerEmail!, 'invite', { signerId: s.id })))
				await auditEvent(tx, row, 'sent', { signerId: s.id, at: now });
		}
	}
}
export async function finishSignature(
	tx: Tx,
	services: SignatureServices,
	row: ContractRow,
	signer: SignerRow,
	values: ContractFieldValues,
	place: string,
	caller: Caller,
	actorUserId?: string,
) {
	const now = services.now();
	requireOpen(row, now);
	if (signer.status !== 'pending') throw conflict();
	if (validateSignerSubmission(row.fieldsSnapshot, signer.roleKey, values).length > 0) throw invalid();
	const roleFields = row.fieldsSnapshot.filter((f) => f.roleKey === signer.roleKey && f.type === 'signature');
	const signatureSha256 = digest(canonicalContractPayload(roleFields.map((f) => values[f.id])));
	const ipHash = caller.ip ? services.secrets.deriveToken(caller.ip, 'contract-ip:' + row.tenantId) : null;
	const userAgentHash = services.secrets.deriveToken(caller.device, 'contract-agent:' + row.tenantId);
	await tx
		.updateTable('contractSigners')
		.set({ status: 'signed', signedAt: now, place, fieldValues: values, ipHash, userAgentHash, updatedAt: now })
		.where('id', '=', signer.id)
		.execute();
	await auditEvent(tx, row, 'signed', {
		actorUserId,
		signerId: signer.id,
		ipHash: ipHash ?? undefined,
		meta: { signatureSha256 },
		at: now,
	});
	const signers = await listSigners(tx, row.id);
	const completed = canSealContract(signers);
	if (completed) await seal(tx, services, row, signers, now);
	else {
		await tx
			.updateTable('contracts')
			.set({ status: computeContractStatus(signers), revision: row.revision + 1, updatedAt: now })
			.where('id', '=', row.id)
			.execute();
		await activateSigners(tx, services, row);
	}
	return { signedAt: now.toISOString(), sealedPdfAvailable: completed };
}
