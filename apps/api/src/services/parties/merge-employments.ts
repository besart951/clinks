import { type Tx } from '@clinks/db/scope';
import { reboundEmploymentEntries } from '@clinks/domain/party-merge';
import type { MergeWrite } from './merge-write.ts';

export async function mergeEmployments(tx: Tx, { plan, now }: MergeWrite) {
	// Keep dropped jobs until every referencing entry has been rebound. Clear employment primaries
	// before moving either side across the person's partial unique index.
	const dropped = [...plan.employmentReplacements.keys()];
	const jobs = [...plan.employments.map((item) => item.id), ...dropped];
	if (jobs.length > 0) {
		// A concurrently added entry must not attach to a dropped job between rebinding rows and deleting it.
		await tx.selectFrom('party_employments').select('id').where('id', 'in', jobs).orderBy('id').forUpdate().execute();
		await tx.updateTable('party_employments').set({ isPrimary: false }).where('id', 'in', jobs).execute();
		for (const emp of plan.employments) {
			await tx
				.updateTable('party_employments')
				.set((eb) => ({
					personPartyId: emp.personPartyId,
					organizationPartyId: emp.organizationPartyId,
					isPrimary: emp.isPrimary,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('id', '=', emp.id)
				.execute();
		}
	}

	return { dropped, jobs };
}

type ContactEntry = MergeWrite['plan']['addresses'][number] | MergeWrite['plan']['contactPoints'][number];
async function mergeEntries(
	tx: Tx,
	table: 'party_contact_points' | 'party_addresses',
	{ keepId, mergeId, now }: MergeWrite,
	entries: readonly ContactEntry[],
) {
	// Clear isPrimary on surviving rows first to avoid partial unique index collisions.
	const survivingIds = entries.map((item) => item.id);
	await tx
		.deleteFrom(table)
		.where('partyId', 'in', [keepId, mergeId])
		.$if(survivingIds.length > 0, (qb) => qb.where('id', 'not in', survivingIds))
		.execute();
	if (survivingIds.length > 0) {
		await tx.updateTable(table).set({ isPrimary: false }).where('id', 'in', survivingIds).execute();
		for (const entry of entries) {
			await tx
				.updateTable(table)
				.set((eb) => ({
					partyId: keepId,
					employmentId: entry.employmentId,
					isPrimary: entry.isPrimary,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('id', '=', entry.id)
				.execute();
		}
	}
}
export async function mergeContactEntries(tx: Tx, change: MergeWrite) {
	await mergeEntries(tx, 'party_contact_points', change, change.plan.contactPoints);
	await mergeEntries(tx, 'party_addresses', change, change.plan.addresses);
}

export async function finishEmployments(
	tx: Tx,
	{ keepId, mergeId, plan, now }: MergeWrite,
	{ dropped, jobs }: Awaited<ReturnType<typeof mergeEmployments>>,
) {
	if (dropped.length > 0) {
		// When organisations merge, these addresses/numbers belong to employees outside the two aggregates.
		const common = ['id', 'partyId', 'context', 'employmentId', 'isPrimary'] as const;
		for (const table of ['party_contact_points', 'party_addresses'] as const) {
			const entries =
				table === 'party_contact_points'
					? await tx
							.selectFrom(table)
							.select([...common, 'channel'])
							.where('employmentId', 'in', jobs)
							.where('partyId', 'not in', [keepId, mergeId])
							.forUpdate()
							.execute()
					: await tx
							.selectFrom(table)
							.select(common)
							.where('employmentId', 'in', jobs)
							.where('partyId', 'not in', [keepId, mergeId])
							.forUpdate()
							.execute();
			for (const [id, update] of reboundEmploymentEntries(entries, plan.employmentReplacements)) {
				await tx
					.updateTable(table)
					.set((eb) => ({ ...update, revision: eb('revision', '+', 1), updatedAt: now }))
					.where('id', '=', id)
					.execute();
			}
		}
		await tx.deleteFrom('party_employments').where('id', 'in', dropped).execute();
	}
}
