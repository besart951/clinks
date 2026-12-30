import { inScope, type Tx } from '@clinks/db/scope';
import { contractScopeAccess } from '@clinks/domain/contracts';
import { hashSecret } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { enforceRateLimit } from '../../rate-limit.ts';
import type { Caller, Services, WithSecrets } from '../context.ts';
import { invalidLink, readContract, type ContractRow, type SignerRow } from './common.ts';
import { authorized } from './signing-proof.ts';

export type SigningAccess = Pick<Services, 'db' | 'limiter' | 'now'> & WithSecrets<'deriveToken'>;
export type GuestCaller = Caller & { proof?: string };
export type Session = {
	otpAuthorized: boolean;
	row: ContractRow;
	signer: SignerRow;
	tokenId: string;
	hash: Uint8Array | null;
	usedAt: Date | null;
	practiceName: string;
};
function active(s: Session, now: Date) {
	if (
		s.row.expiresAt <= now ||
		['declined', 'revoked', 'expired'].includes(s.row.status) ||
		['declined', 'revoked'].includes(s.signer.status)
	)
		throw invalidLink();
}
export function writable(s: Session) {
	if (s.signer.status !== 'pending' || s.usedAt || s.row.status === 'signed') throw invalidLink();
}
export function verified(s: Session) {
	if (s.row.requireOtp && !s.otpAuthorized) throw new ApiError(403, 'error.ws.contract_otp_required');
}

export async function withSigningLink<T>(
	services: SigningAccess,
	token: string,
	caller: GuestCaller,
	fn: (tx: Tx, s: Session) => Promise<T>,
) {
	await enforceRateLimit(services.limiter, 'contract-link:' + (caller.ip ?? 'unknown'), 90);
	const link = await services.db
		.selectFrom('auth.oneTimeTokens')
		.select(['id', 'tenantId', 'contractSignerId'])
		.where('purpose', '=', 'contract_sign')
		.where('tokenHash', '=', hashSecret(token))
		.where('expiresAt', '>', services.now())
		.executeTakeFirst();
	if (!link?.tenantId || !link.contractSignerId) throw invalidLink();
	const { tenantId, contractSignerId } = link;
	return inScope(services.db, { tenantId, userId: null }, async (tx) => {
		const found = await tx
			.selectFrom('contractSigners')
			.select('contractId')
			.where('id', '=', contractSignerId)
			.where('kind', '=', 'external')
			.executeTakeFirst();
		if (!found) throw invalidLink();
		const row = await readContract(tx, found.contractId, true);
		const signer = await tx
			.selectFrom('contractSigners')
			.selectAll()
			.where('id', '=', contractSignerId)
			.executeTakeFirstOrThrow();
		const auth = await tx
			.selectFrom('auth.oneTimeTokens')
			.select(['contractSignatureHash', 'usedAt', 'expiresAt'])
			.where('id', '=', link.id)
			.executeTakeFirst();
		if (!auth || auth.expiresAt <= services.now()) throw invalidLink();
		const tenant = await tx
			.selectFrom('tenants')
			.select(['name', 'enabledModules'])
			.where('id', '=', row.tenantId)
			.executeTakeFirstOrThrow();
		const mod = contractScopeAccess[row.scope].module;
		if (mod && !tenant.enabledModules.includes(mod)) throw invalidLink();
		const s = {
			otpAuthorized: authorized(services, link.id, caller.proof),
			row,
			signer,
			tokenId: link.id,
			hash: auth.contractSignatureHash,
			usedAt: auth.usedAt,
			practiceName: tenant.name,
		};
		active(s, services.now());
		return fn(tx, s);
	});
}

export async function invalidateLinks(tx: Tx, id: string, now: Date) {
	await tx
		.updateTable('auth.oneTimeTokens')
		.set({ usedAt: now })
		.where('contractSignerId', 'in', tx.selectFrom('contractSigners').select('id').where('contractId', '=', id))
		.where('usedAt', 'is', null)
		.execute();
	await tx
		.updateTable('contractSigners')
		.set({ status: 'revoked', updatedAt: now })
		.where('contractId', '=', id)
		.where('status', 'in', ['pending', 'waiting'])
		.execute();
}
