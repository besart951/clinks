import { audit } from '../audit.ts';
import type { Tx } from '@clinks/db/scope';
import type { ContractScope, ContractStatus } from '@clinks/domain/contracts';
import { validateSignerSubmission, type TypedSignature, type VectorSignatureStrokes } from '@clinks/domain/contracts';
import { ApiError, rateLimited } from '../../errors.ts';
import type { Services } from '../context.ts';
import type { MemberScope } from '../permissions.ts';
import {
	requireWrite,
	requireOpen,
	readContract,
	contractSummary,
	summaryColumns,
	signerSummary,
	listSigners,
	invalid,
	auditEvent,
} from './common.ts';
import { links } from './issue.ts';
import { invalidateLinks } from './public.ts';
import { contractMail } from './mail.ts';
import { sealedPdf } from './storage.ts';

export async function listContracts(
	tx: Tx,
	now: Date,
	member: MemberScope,
	filters: { scope?: ContractScope; status?: ContractStatus; partyId?: string; q?: string; mine?: boolean },
) {
	if (filters.mine && (filters.partyId || (filters.scope && filters.scope !== 'hr'))) throw invalid();
	if (
		filters.partyId &&
		!(await tx.selectFrom('parties').select('id').where('id', '=', filters.partyId).executeTakeFirst())
	)
		throw new ApiError(404, 'error.ws.not_found');
	let q = tx.selectFrom('contracts').select(summaryColumns);
	if (filters.mine)
		q = q
			.where('scope', '=', 'hr')
			.where(
				'partyId',
				'in',
				tx
					.selectFrom('employee_facets')
					.select('partyId')
					.where('tenantId', '=', member.tenantId)
					.where('userId', '=', member.userId),
			);
	else if (filters.scope) q = q.where('scope', '=', filters.scope);
	if (filters.partyId) q = q.where('partyId', '=', filters.partyId);
	if (filters.q) q = q.where('title', 'ilike', '%' + filters.q.replace(/[\\%_]/gu, '\\$&') + '%');
	if (filters.status === 'expired')
		q = q.where((eb) =>
			eb.or([
				eb('status', '=', 'expired'),
				eb.and([eb('status', 'in', ['pending', 'partially_signed']), eb('expiresAt', '<=', now)]),
			]),
		);
	else if (filters.status) {
		q = q.where('status', '=', filters.status);
		if (['pending', 'partially_signed'].includes(filters.status)) q = q.where('expiresAt', '>', now);
	}
	return (await q.orderBy('createdAt', 'desc').orderBy('id').execute()).map((r) => contractSummary(r, now));
}
export async function contractDetail(tx: Tx, services: Services, id: string, scope: MemberScope) {
	const row = await readContract(tx, id),
		events = await tx
			.selectFrom('contractAuditEvents')
			.select(['id', 'eventType', 'createdAt', 'signerId'])
			.where('contractId', '=', id)
			.orderBy('createdAt')
			.orderBy('id')
			.execute();
	// Bearer handoffs permit signatures and are only issued to staff with write access.
	let canShare = true;
	try {
		await requireWrite(tx, scope, row.scope);
	} catch (e) {
		if (!(e instanceof ApiError) || e.status !== 403) throw e;
		canShare = false;
	}
	return {
		...contractSummary(row, services.now()),
		requireOtp: row.requireOtp,
		declineReason: row.declineReason,
		fields: row.fieldsSnapshot,
		documentJson: row.snapshotJson,
		signers: (await listSigners(tx, id)).map(signerSummary),
		links: canShare ? await links(tx, services, id) : [],
		auditEvents: events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
	};
}
export async function remind(tx: Tx, scope: MemberScope, services: Services, id: string) {
	const row = await readContract(tx, id, true);
	await requireWrite(tx, scope, row.scope);
	const now = services.now();
	requireOpen(row, now);
	const candidates = (await listSigners(tx, id)).filter(
		(s) => s.status === 'pending' && s.kind === 'external' && s.signerEmail,
	);
	if (!candidates.length) throw invalid();
	const due = candidates.filter((s) => !s.remindedAt || now.getTime() - s.remindedAt.getTime() >= 12 * 3600000);
	if (!due.length) throw rateLimited();
	for (const s of due) {
		if (await contractMail(tx, services, row, s.signerEmail!, 'remind', { signerId: s.id })) {
			await tx.updateTable('contractSigners').set({ remindedAt: now }).where('id', '=', s.id).execute();
			await auditEvent(tx, row, 'reminded', { actorUserId: scope.userId, at: now, signerId: s.id });
		}
	}
}
export async function revoke(tx: Tx, scope: MemberScope, services: Services, id: string) {
	const row = await readContract(tx, id, true);
	await requireWrite(tx, scope, row.scope);
	if (row.status === 'revoked') return;
	const now = services.now();
	requireOpen(row, now);
	await tx
		.updateTable('contracts')
		.set({ status: 'revoked', updatedAt: now, revokedAt: now, revision: row.revision + 1 })
		.where('id', '=', id)
		.execute();
	await invalidateLinks(tx, id, now);
	await auditEvent(tx, row, 'revoked', { at: now, actorUserId: scope.userId });
}
export async function downloadPdf(tx: Tx, scope: MemberScope, services: Services, id: string) {
	const row = await readContract(tx, id);
	const bytes = await sealedPdf(tx, services, row);
	// General audit stream omits all clinical metadata and document contents.
	await audit(
		tx,
		{ tenantId: scope.tenantId, actorId: scope.userId, action: 'contract.pdf_accessed', target: id },
		null,
	);
	return bytes;
}
export async function getSavedSignature(tx: Tx, scope: MemberScope) {
	const row = await tx
		.selectFrom('auth.userSavedSignatures')
		.select('signature')
		.where('tenantId', '=', scope.tenantId)
		.where('userId', '=', scope.userId)
		.executeTakeFirst();
	return { signature: row?.signature ?? null };
}
export async function saveSignature(tx: Tx, scope: MemberScope, signature: TypedSignature | VectorSignatureStrokes) {
	if (
		validateSignerSubmission([{ id: 'signature', type: 'signature', roleKey: 'me', label: '', required: true }], 'me', {
			signature,
		}).length
	)
		throw invalid();
	await tx
		.insertInto('auth.userSavedSignatures')
		.values({ ...scope, signature })
		.onConflict((oc) => oc.columns(['tenantId', 'userId']).doUpdateSet({ signature, updatedAt: new Date() }))
		.execute();
}
