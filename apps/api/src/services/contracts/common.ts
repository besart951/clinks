import { createHash } from 'node:crypto';
import { sql, type Selectable } from 'kysely';
import { inScope, type Tx } from '@clinks/db/scope';
import type { Database } from '@clinks/db/schema';
import { contractScopeAccess, type ContractScope } from '@clinks/domain/contracts';
import { publicRoutes, webLink } from '@clinks/contracts/public-links';
import type { AccessClaims } from '../../tokens.ts';
import { ApiError, forbidden } from '../../errors.ts';
import { uuid } from '../../crypto.ts';
import { activeRole, requirePermission, type MemberScope } from '../permissions.ts';
import type { Services } from '../context.ts';

export type ContractRow = Selectable<Database['contracts']>;
export type SignerRow = Selectable<Database['contractSigners']>;
export const missing = () => new ApiError(404, 'error.ws.not_found');
export const invalid = () => new ApiError(400, 'error.validation');
export const conflict = () => new ApiError(409, 'error.conflict');
export const invalidLink = () => new ApiError(404, 'error.ws.contract_link_invalid');
export const digest = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
export async function workspace<T>(
	services: Services,
	claims: AccessClaims,
	fn: (tx: Tx, scope: MemberScope) => Promise<T>,
) {
	if (!claims.tenant_id) throw forbidden();
	const scope = { tenantId: claims.tenant_id, userId: claims.sub };
	return inScope(services.db, scope, async (tx) => {
		if (!(await activeRole(tx, scope.tenantId, scope.userId))) throw forbidden();
		return fn(tx, scope);
	});
}
export const requireWrite = (tx: Tx, scope: MemberScope, kind: ContractScope) =>
	requirePermission(tx, scope.tenantId, scope.userId, contractScopeAccess[kind].write);
export const tokenFor = (services: Services, signerId: string) =>
	services.secrets.deriveToken(signerId, 'contract-sign');
export const signingUrl = (services: Services, signerId: string) =>
	webLink(services.config.WEB_ORIGIN, publicRoutes.contractSign(tokenFor(services, signerId)));
export function handoffUrl(services: Services, contractId: string, signerId: string) {
	// Migrated invitations use the original receipt ID and token derivation.
	return contractId === signerId
		? webLink(
				services.config.WEB_ORIGIN,
				publicRoutes.contractSign(services.secrets.deriveToken(contractId, 'physio-signing-link')),
			)
		: signingUrl(services, signerId);
}
export const iso = (date: Date | null) => date?.toISOString() ?? null;
export const summaryColumns = [
	'id',
	'scope',
	'kind',
	'title',
	'partyId',
	'locale',
	'templateId',
	'templateVersionId',
	'status',
	'expiresAt',
	'createdAt',
	'completedAt',
] as const;
export function contractSummary(row: Pick<ContractRow, (typeof summaryColumns)[number]>, now: Date) {
	const { id, scope, kind, title, partyId, locale, templateId, templateVersionId } = row;
	const status =
		(row.status === 'pending' || row.status === 'partially_signed') && row.expiresAt <= now ? 'expired' : row.status;
	return {
		id,
		scope,
		kind,
		title,
		partyId,
		locale,
		templateId,
		templateVersionId,
		status,
		expiresAt: row.expiresAt.toISOString(),
		createdAt: row.createdAt.toISOString(),
		completedAt: iso(row.completedAt),
	};
}
export function signerSummary(row: SignerRow) {
	const { id, roleKey, roleLabel, kind, required, signingOrder, signerName, signerEmail, status, place } = row;
	return {
		id,
		roleKey,
		roleLabel,
		kind,
		required,
		signingOrder,
		signerName,
		signerEmail,
		status,
		place,
		signedAt: iso(row.signedAt),
	};
}
export function listSigners(tx: Tx, contractId: string) {
	return tx
		.selectFrom('contractSigners')
		.selectAll()
		.where('contractId', '=', contractId)
		.orderBy('signingOrder')
		.orderBy('id')
		.execute();
}
export async function readContract(tx: Tx, id: string, lock = false) {
	let q = tx.selectFrom('contracts').selectAll().where('id', '=', id);
	if (lock) q = q.forUpdate();
	const row = await q.executeTakeFirst();
	if (!row) throw missing();
	return row;
}
export function requireOpen(record: ContractRow, now: Date) {
	if (!['pending', 'partially_signed'].includes(record.status) || record.expiresAt <= now) throw conflict();
}
export async function auditEvent(
	tx: Tx,
	row: Pick<ContractRow, 'id' | 'tenantId'>,
	eventType: Selectable<Database['contractAuditEvents']>['eventType'],
	options: { actorUserId?: string; signerId?: string; ipHash?: string; meta?: Record<string, unknown>; at: Date },
) {
	const { at, ...detail } = options;
	await tx
		.insertInto('contractAuditEvents')
		.values({ id: uuid(), contractId: row.id, tenantId: row.tenantId, eventType, ...detail, createdAt: at })
		.execute();
}
// A stable, recursively canonical representation binds a retry to the same validated payload.
export function canonical(value: unknown): string {
	return JSON.stringify(value, (_key, v: unknown) =>
		v && typeof v === 'object' && !Array.isArray(v)
			? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
			: v,
	);
}
export async function reserve(
	tx: Tx,
	scope: MemberScope,
	operation: 'issue' | 'template' | 'version',
	requestId: string | undefined,
	input: unknown,
) {
	if (!requestId) return { id: uuid(), replay: false };
	const payloadHash = Buffer.from(digest(canonical(input)), 'hex');
	const row = await tx
		.insertInto('auth.contractRequests')
		.values({ id: uuid(), ...scope, operation, requestId, payloadHash })
		.onConflict((oc) => oc.columns(['tenantId', 'userId', 'operation', 'requestId']).doNothing())
		.returning('id')
		.executeTakeFirst();
	if (row) return { ...row, replay: false };
	const previous = await tx
		.selectFrom('auth.contractRequests')
		.select(['id', 'payloadHash'])
		.where('operation', '=', operation)
		.where('requestId', '=', requestId)
		.executeTakeFirstOrThrow();
	if (!payloadHash.equals(previous.payloadHash)) throw conflict();
	return { id: previous.id, replay: true };
}
export const lockKey = (tx: Tx, key: string) =>
	sql`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`.execute(tx);
