import { type Tx } from '@clinks/db/scope';
import { sql } from 'kysely';
import { uuid } from '../../crypto.ts';
import { labelOptions } from '../parties/label-options.ts';
import { uniteLabels } from '@clinks/domain/contact-labels';
import type { LabelId } from '@clinks/domain/ids';
import { findPartyByEmail } from '../parties/aggregate.ts';

/** The party with this email address, given the form's labels (the form's option wins a single-choice group), or a new one. */
export async function partyWithLabels(
	tx: Tx,
	tenantId: string,
	request: { firstName: string; lastName: string; email: string; labels: string[] },
	now: Date,
): Promise<string> {
	// Two independent links for one new address must create only one person.
	await sql`select pg_advisory_xact_lock(hashtextextended(${'newsletter:' + tenantId + ':' + request.email}, 0))`.execute(
		tx,
	);
	const existingId = await findPartyByEmail(tx, request.email);
	if (existingId) {
		const existing = await tx
			.selectFrom('parties')
			.select(['id', 'labels'])
			.where('id', '=', existingId)
			.forUpdate()
			.executeTakeFirstOrThrow();
		const before = existing.labels as LabelId[];
		const added = request.labels as LabelId[];
		const options = await labelOptions(tx, [...before, ...added]);
		const labels = uniteLabels([added, before], (id) => options.get(id)?.group);
		await tx
			.updateTable('parties')
			.set((eb) => ({ labels: JSON.stringify(labels), revision: eb('revision', '+', 1), updatedAt: now }))
			.where('id', '=', existing.id)
			.execute();
		return String(existing.id);
	}
	const id = uuid();
	const displayName = `${request.firstName} ${request.lastName}`.trim() || request.email;
	await tx
		.insertInto('parties')
		.values({
			id,
			tenantId,
			kind: 'person',
			displayName,
			labels: JSON.stringify(request.labels),
			createdAt: now,
			updatedAt: now,
		})
		.execute();
	await tx
		.insertInto('party_people')
		.values({
			id,
			tenantId,
			partyId: id,
			kind: 'person',
			firstName: request.firstName,
			lastName: request.lastName,
			createdAt: now,
			updatedAt: now,
		})
		.execute();
	await tx
		.insertInto('party_contact_points')
		.values({
			id: uuid(),
			tenantId,
			partyId: id,
			channel: 'email',
			context: 'private',
			employmentId: null,
			value: request.email.trim().toLowerCase(),
			isPrimary: true,
			createdAt: now,
			updatedAt: now,
		})
		.execute();
	return id;
}
