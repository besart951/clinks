import { createHash, createHmac } from 'node:crypto';
import { sql } from 'kysely';
import { contractTextDocument } from '@clinks/domain/contracts';
import {
	createPatientTemplate,
	listPatientTemplates,
	patientFields,
	patientText,
	updatePatientTemplate,
} from './patient-contract-templates.ts';

import { inScope, type Tx } from '@clinks/db/scope';
import type {
	ContractCreate,
	ContractContent,
	PatientContract,
	SignatureInput,
} from '@clinks/contracts/physio-contracts';
import { nodeAssets } from '@clinks/invoice-pdf/node-assets';
import { ContractPdfTextError, renderPhysioContract } from '@clinks/contract-pdf/legacy';
import { hashSecret, uuid } from '../crypto.ts';
import { ApiError } from '../errors.ts';
import { translate } from '../i18n.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { findLink, issueLink } from './one-time.ts';
import { withPermission } from './permissions.ts';
import { reserveContractCreation } from './patient-contract-receipts.ts';

const summaryColumns = [
	'id',
	'title',
	sql<string>`snapshot_json->'attrs'->>'patientName'`.as('patientName'),
	sql<string>`snapshot_json->'attrs'->>'practiceName'`.as('practiceName'),
	'createdAt',
	'completedAt as signedAt',
	'revokedAt',
	'expiresAt',
] as const;
type Summary = {
	id: string;
	title: string;
	patientName: string;
	practiceName: string;
	createdAt: Date;
	signedAt: Date | null;
	revokedAt: Date | null;
	expiresAt: Date;
};
const missing = () => new ApiError(404, 'error.ws.not_found');
const invalid = () => new ApiError(404, 'error.ws.contract_link_invalid');

function summary(row: Summary, now: Date): PatientContract {
	return {
		id: row.id,
		title: row.title,
		patientName: row.patientName,
		practiceName: row.practiceName,
		issuedAt: row.createdAt.toISOString(),
		signedAt: row.signedAt?.toISOString() ?? null,
		expiresAt: row.expiresAt.toISOString(),
		status: row.signedAt ? 'signed' : row.revokedAt ? 'revoked' : row.expiresAt <= now ? 'expired' : 'pending',
	};
}
function patient(tx: Tx, id: string) {
	return tx
		.selectFrom('parties')
		.innerJoin('party_roles', 'party_roles.partyId', 'parties.id')
		.select('parties.displayName')
		.where('parties.id', '=', id)
		.where('party_roles.role', '=', 'patient')
		.executeTakeFirst();
}
type RenderInput = {
	id: string;
	title: string;
	body: string;
	patientName: string;
	practiceName: string;
	locale: 'de-CH' | 'en-US';
};
async function render(
	row: RenderInput,
	signature?: { signerName: string; place: string; strokes: SignatureInput['strokes']; signedAt: string },
) {
	try {
		return await renderPhysioContract(
			{
				id: row.id,
				title: row.title,
				body: row.body,
				practice: row.practiceName,
				patient: row.patientName,
				locale: row.locale,
				t: (key, params) => translate(row.locale, key, params),
				signature,
			},
			await nodeAssets(),
		);
	} catch (err) {
		if (err instanceof ContractPdfTextError) throw new ApiError(422, 'error.ws.contract_text_unsupported');
		throw err;
	}
}

export class PhysioContracts {
	private readonly services: Services;
	constructor(services: Services) {
		this.services = services;
	}
	templates(claims: AccessClaims) {
		return withPermission(this.services.db, claims, 'physio.read', listPatientTemplates);
	}
	createTemplate(claims: AccessClaims, input: ContractCreate) {
		return withPermission(this.services.db, claims, 'physio.write', async (tx, scope) =>
			createPatientTemplate(
				tx,
				scope,
				await reserveContractCreation(tx, scope, input, { operation: 'template' }),
				input,
			),
		);
	}
	saveTemplate(claims: AccessClaims, content: ContractContent, original: { id: string; revision: number }) {
		return withPermission(this.services.db, claims, 'physio.write', (tx, scope) =>
			updatePatientTemplate(tx, scope, original.id, original.revision, content, this.services.now()),
		);
	}
	deleteTemplate(claims: AccessClaims, id: string) {
		return withPermission(this.services.db, claims, 'physio.write', async (tx) => {
			await tx
				.updateTable('contractTemplates')
				.set({ archived: true, updatedAt: this.services.now() })
				.where('id', '=', id)
				.where('scope', '=', 'physio')
				.where(
					'currentVersionId',
					'in',
					tx
						.selectFrom('contractTemplateVersions')
						.select('id')
						.where(sql<boolean>`fields = ${JSON.stringify(patientFields)}::jsonb`),
				)
				.where('archived', '=', false)
				.execute();
		});
	}

	list(claims: AccessClaims, id: string) {
		return withPermission(this.services.db, claims, 'physio.read', async (tx) => {
			if (!(await patient(tx, id))) throw missing();
			const rows = await tx
				.selectFrom('contracts')
				.select(summaryColumns)
				.where('scope', '=', 'physio')
				.where('templateVersionId', 'is', null)
				.where('partyId', '=', id)
				.orderBy('createdAt', 'desc')
				.orderBy('id')
				.execute();
			return rows.map((row) => summary(row, this.services.now()));
		});
	}
	issue(claims: AccessClaims, partyId: string, input: ContractCreate, caller: Caller) {
		return withPermission(this.services.db, claims, 'physio.write', async (tx, scope) => {
			const person = await patient(tx, partyId);
			if (!person) throw missing();
			const receipt = await reserveContractCreation(tx, scope, input, { operation: 'issue', partyId });
			const token = this.services.secrets.deriveToken(receipt.id, 'physio-signing-link');
			const now = this.services.now();
			if (receipt.replay) {
				const existing = await tx
					.selectFrom('contracts')
					.select(summaryColumns)
					.where('scope', '=', 'physio')
					.where('templateVersionId', 'is', null)
					.where('id', '=', receipt.id)
					.where('partyId', '=', partyId)
					.executeTakeFirst();
				if (!existing || !(await findLink(tx, 'contract_sign', token, now))) throw new ApiError(409, 'error.conflict');
				return { contract: summary(existing, now), token };
			}
			const practice = await tx
				.selectFrom('tenants')
				.select(['name', 'locale'])
				.where('id', '=', scope.tenantId)
				.executeTakeFirstOrThrow();
			const expiresAt = new Date(now.getTime() + 24 * 60 * 60_000);
			const snapshot: RenderInput = {
				title: input.title,
				body: input.body,
				id: receipt.id,
				practiceName: practice.name,
				patientName: person.displayName,
				locale: practice.locale === 'en-US' ? 'en-US' : 'de-CH',
			};
			// Verify the exact issued text can be archived before the patient sees a signing link.
			await render(snapshot);
			const row = await tx
				.insertInto('contracts')
				.values({
					id: snapshot.id,
					title: snapshot.title,
					locale: snapshot.locale,
					scope: 'physio',
					kind: 'editor',
					snapshotJson: {
						...contractTextDocument(input.body),
						attrs: { practiceName: snapshot.practiceName, patientName: snapshot.patientName },
					},
					fieldsSnapshot: JSON.stringify(patientFields),
					tenantId: scope.tenantId,
					createdBy: scope.userId,
					partyId,
					expiresAt,
					createdAt: now,
				})
				.returning(summaryColumns)
				.executeTakeFirstOrThrow();
			await tx
				.insertInto('contractSigners')
				.values({
					id: row.id,
					tenantId: scope.tenantId,
					contractId: row.id,
					roleKey: 'patient',
					roleLabel: 'Patient:in',
					kind: 'external',
					partyId,
					signerName: person.displayName,
				})
				.execute();
			await tx
				.insertInto('contractAuditEvents')
				.values({
					id: uuid(),
					tenantId: scope.tenantId,
					contractId: row.id,
					eventType: 'issued',
					actorUserId: scope.userId,
					createdAt: now,
				})
				.execute();
			await issueLink(
				tx,
				{
					purpose: 'contract_sign',
					tenantId: scope.tenantId,
					contractSignerId: row.id,
					now,
					expiresAt,
				},
				token,
			);
			await audit(
				tx,
				{ action: 'physio.contract_issued', actorId: scope.userId, tenantId: scope.tenantId, target: row.id },
				caller,
			);
			return { contract: summary(row, now), token };
		});
	}
	revoke(claims: AccessClaims, id: string, caller: Caller) {
		return withPermission(this.services.db, claims, 'physio.write', async (tx, scope) => {
			const now = this.services.now();
			const result = await tx
				.updateTable('contracts')
				.set((eb) => ({ status: 'revoked', revokedAt: now, updatedAt: now, revision: eb('revision', '+', 1) }))
				.where('id', '=', id)
				.where('scope', '=', 'physio')
				.where('templateVersionId', 'is', null)
				.where('completedAt', 'is', null)
				.where('revokedAt', 'is', null)
				.executeTakeFirst();
			if (!result.numUpdatedRows) {
				const existing = await tx
					.selectFrom('contracts')
					.select('revokedAt')
					.where('id', '=', id)
					.where('scope', '=', 'physio')
					.where('templateVersionId', 'is', null)
					.executeTakeFirst();
				if (!existing?.revokedAt) throw missing();
				return;
			}
			await tx
				.updateTable('contractSigners')
				.set({ status: 'revoked', updatedAt: now })
				.where('contractId', '=', id)
				.execute();
			await tx
				.insertInto('contractAuditEvents')
				.values({
					id: uuid(),
					tenantId: scope.tenantId,
					contractId: id,
					eventType: 'revoked',
					actorUserId: scope.userId,
					createdAt: now,
				})
				.execute();
			await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: now })
				.where('contractSignerId', '=', id)
				.where('usedAt', 'is', null)
				.execute();
			await audit(
				tx,
				{ action: 'physio.contract_revoked', actorId: scope.userId, tenantId: scope.tenantId, target: id },
				caller,
			);
		});
	}
	pdf(claims: AccessClaims, id: string) {
		return withPermission(this.services.db, claims, 'physio.read', async (tx) => {
			const row = await tx
				.selectFrom('contracts')
				.select(['archivedPdfBytes as pdf', 'sealedPdfSha256 as sha256'])
				.where('id', '=', id)
				.where('scope', '=', 'physio')
				.where('templateVersionId', 'is', null)
				.executeTakeFirst();
			if (!row?.pdf) throw missing();
			if (createHash('sha256').update(row.pdf).digest('hex') !== row.sha256) throw new ApiError(500, 'error.internal');
			return row.pdf;
		});
	}
	private async link(token: string, caller: Caller, action: 'preview' | 'sign') {
		enforceRateLimit(this.services.limiter, 'physio-sign:' + (caller.ip ?? 'unknown'), 90);
		let query = this.services.db
			.selectFrom('auth.oneTimeTokens')
			.select(['id', 'tenantId', 'contractSignerId'])
			.where('purpose', '=', 'contract_sign')
			.where('tokenHash', '=', hashSecret(token))
			.where('expiresAt', '>', this.services.now());
		if (action === 'preview') query = query.where('usedAt', 'is', null);
		const link = await query.executeTakeFirst();
		if (!link?.tenantId || !link.contractSignerId) throw invalid();
		return { id: link.contractSignerId, tenantId: link.tenantId, tokenId: link.id };
	}
	private async contractForLink(tx: Tx, id: string, action: 'preview' | 'sign') {
		let query = tx
			.selectFrom('contracts')
			.innerJoin('tenants', 'tenants.id', 'contracts.tenantId')
			.select([
				'contracts.id',
				'title',
				'snapshotJson',
				sql<string>`snapshot_json->'attrs'->>'patientName'`.as('patientName'),
				sql<string>`snapshot_json->'attrs'->>'practiceName'`.as('practiceName'),
				'contracts.locale',
				'completedAt as signedAt',
				'expiresAt',
				'partyId',
				'tenants.enabledModules',
			])
			.where('contracts.id', '=', id)
			.where('contracts.scope', '=', 'physio')
			.where('revokedAt', 'is', null)
			.where('expiresAt', '>', this.services.now());
		if (action === 'sign') query = query.forUpdate('contracts');
		else query = query.where('completedAt', 'is', null);
		const row = await query.executeTakeFirst();
		if (!row?.enabledModules.includes('physio') || !(await patient(tx, row.partyId))) throw invalid();
		return { ...row, body: patientText(row.snapshotJson) };
	}
	async preview(token: string, caller: Caller) {
		const link = await this.link(token, caller, 'preview');
		return inScope(this.services.db, { tenantId: link.tenantId, userId: null }, async (tx) => {
			const { id, title, body, patientName, practiceName, expiresAt } = await this.contractForLink(
				tx,
				link.id,
				'preview',
			);
			return { id, title, body, patientName, practiceName, expiresAt: expiresAt.toISOString() };
		});
	}
	async sign(input: SignatureInput, caller: Caller) {
		const link = await this.link(input.token, caller, 'sign');
		return inScope(this.services.db, { tenantId: link.tenantId, userId: null }, async (tx) => {
			const row = await this.contractForLink(tx, link.id, 'sign');
			const now = this.services.now();
			if (row.expiresAt <= now) throw invalid();
			const { signerName, place, strokes } = input;
			// Bind a receipt to this link and the validated signature without persisting raw strokes.
			const fingerprint = createHmac('sha256', input.token)
				.update(JSON.stringify([signerName, place, strokes.map((line) => line.map(({ x, y }) => [x, y]))]))
				.digest();
			if (row.signedAt) {
				// Read after taking the contract lock so a simultaneous request sees the committed receipt.
				const receipt = await tx
					.selectFrom('auth.oneTimeTokens')
					.select('id')
					.where('id', '=', link.tokenId)
					.where('usedAt', 'is not', null)
					.where('expiresAt', '>', now)
					.where('contractSignatureHash', '=', fingerprint)
					.executeTakeFirst();
				if (!receipt) throw invalid();
				return { signedAt: row.signedAt.toISOString() };
			}
			const signedAt = now.toISOString();
			const bytes = await render(row, { signerName, place, strokes, signedAt });
			if (bytes.length > 2097152) throw new ApiError(413, 'error.validation');
			const completedAt = this.services.now();
			if (row.expiresAt <= completedAt) throw invalid();
			const spent = await tx
				.updateTable('auth.oneTimeTokens')
				.set({ usedAt: completedAt, contractSignatureHash: fingerprint })
				.where('id', '=', link.tokenId)
				.where('usedAt', 'is', null)
				.where('expiresAt', '>', completedAt)
				.executeTakeFirst();
			if (!spent.numUpdatedRows) throw invalid();
			const sha256 = createHash('sha256').update(bytes).digest('hex');
			await tx
				.updateTable('contracts')
				.set((eb) => ({
					status: 'signed',
					completedAt: now,
					archivedPdfBytes: Buffer.from(bytes),
					sealedPdfSha256: sha256,
					sealedPdfObjectKey: 'db:' + row.id,
					updatedAt: now,
					revision: eb('revision', '+', 1),
				}))
				.where('id', '=', row.id)
				.executeTakeFirstOrThrow();
			await tx
				.updateTable('contractSigners')
				.set({ status: 'signed', signedAt: now, place, signerName, updatedAt: now })
				.where('id', '=', link.id)
				.execute();
			await tx
				.insertInto('contractAuditEvents')
				.values([
					{
						id: uuid(),
						tenantId: link.tenantId,
						contractId: row.id,
						signerId: link.id,
						eventType: 'signed',
						createdAt: now,
					},
					{ id: uuid(), tenantId: link.tenantId, contractId: row.id, eventType: 'sealed', createdAt: completedAt },
				])
				.execute();
			await audit(
				tx,
				{ action: 'physio.contract_signed', actorId: null, tenantId: link.tenantId, target: row.id, meta: { sha256 } },
				caller,
			);
			return { signedAt };
		});
	}
}
