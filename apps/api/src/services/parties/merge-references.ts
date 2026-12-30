import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import { mergePartyTargets } from '@clinks/domain/documents';
import type { MergeWrite } from './merge-write.ts';

type Parties = Pick<MergeWrite, 'keepId' | 'mergeId' | 'now'>;
async function moveViewers(tx: Tx, { keepId, mergeId }: Parties) {
	// Distinct viewer identities can own independent subscriptions and access grants.
	// Require an explicit identity decision instead of merging their portal permissions.
	const viewers = await tx
		.selectFrom('auth.mediaViewers')
		.select(['id', 'scope'])
		.where('partyId', 'in', [keepId, mergeId])
		.forUpdate()
		.execute();
	if (new Set(viewers.map((v) => v.scope)).size !== viewers.length) throw new ApiError(409, 'error.conflict');
	await tx.updateTable('auth.mediaViewers').set({ partyId: keepId }).where('partyId', '=', mergeId).execute();
	await tx.updateTable('auth.mediaViewerTickets').set({ partyId: keepId }).where('partyId', '=', mergeId).execute();
}
const versionedRecords = [
	'appointments',
	'invoices',
	'tasks',
	'mails',
	'prescriptions',
	'physio_notes',
	'spitex_notes',
	'spitex_visit_needs',
] as const;

async function moveRecords(tx: Tx, { keepId, mergeId, now }: Parties) {
	await tx
		.updateTable('contractSigners')
		.set({ partyId: keepId, updatedAt: now })
		.where('partyId', '=', mergeId)
		.execute();
	await tx
		.updateTable('contracts')
		.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
		.where('partyId', '=', mergeId)
		.execute();

	for (const table of versionedRecords) {
		await tx
			.updateTable(table)
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute();
	}
	await tx.updateTable('mailOutbox').set({ partyId: keepId }).where('partyId', '=', mergeId).execute();
	await tx
		.updateTable('contact_comments')
		.set((eb) => ({
			target: JSON.stringify({ kind: 'party', id: keepId }),
			revision: eb('revision', '+', 1),
			updatedAt: now,
		}))
		.where(sql<boolean>`target->>'kind' = 'party' AND target->>'id' = ${mergeId}`)
		.execute();
}

async function preserveConsent(tx: Tx, { keepId, mergeId }: Parties) {
	// `newsletter_consents` is an append-only ledger (`clinks_api` has SELECT + INSERT only); preserve history on
	// `keepId` by copying entries before `DELETE FROM parties` cascades the old rows away.
	const mergeConsents = await tx
		.selectFrom('newsletterConsents')
		.select([
			'tenantId',
			'status',
			'source',
			'email',
			'consentText',
			'note',
			'ipHash',
			'actorId',
			'campaignId',
			'createdAt',
		])
		.where('partyId', '=', mergeId)
		.execute();
	if (mergeConsents.length > 0) {
		await tx
			.insertInto('newsletterConsents')
			.values(
				mergeConsents.map((row) => ({
					id: uuid(),
					tenantId: row.tenantId,
					partyId: keepId,
					status: row.status,
					source: row.source,
					email: row.email,
					consentText: row.consentText,
					note: row.note,
					ipHash: row.ipHash,
					actorId: row.actorId,
					campaignId: row.campaignId,
					createdAt: row.createdAt,
				})),
			)
			.execute();
	}
}

async function moveDocuments(tx: Tx, { keepId, mergeId, now }: Parties) {
	const docs = await tx
		.selectFrom('documents')
		.select(['id', 'targets'])
		.where(sql<boolean>`targets @> ${JSON.stringify([{ kind: 'party', id: mergeId }])}::jsonb`)
		.execute();
	for (const doc of docs) {
		const next = mergePartyTargets(doc.targets, keepId, mergeId);
		await tx
			.updateTable('documents')
			.set((eb) => ({ targets: JSON.stringify(next), revision: eb('revision', '+', 1), updatedAt: now }))
			.where('id', '=', doc.id)
			.execute();
	}
}

export async function repointReferences(tx: Tx, change: Parties) {
	await sql`select set_config('clinks.merging_party', 'on', true)`.execute(tx);
	await moveViewers(tx, change);
	await moveRecords(tx, change);
	await sql`select set_config('clinks.merging_party', '', true)`.execute(tx);
	await preserveConsent(tx, change);
	await moveDocuments(tx, change);
}
