import type { Tx } from '@clinks/db/scope';
import type { PartyId } from '@clinks/domain/ids';
import { uuid } from '../../crypto.ts';

/** Ensures a workspace member has a corresponding person `party`, `'employee'` role and `employee_facets` row. */
export async function bootstrapEmployeeParty(
	tx: Tx,
	tenantId: string,
	user: { id: string; email: string; firstName: string; lastName: string; jobTitle?: string },
): Promise<PartyId> {
	const existing = await tx
		.selectFrom('employee_facets')
		.select('partyId')
		.where('userId', '=', user.id)
		.executeTakeFirst();
	if (existing) return existing.partyId as PartyId;

	const partyId = uuid() as PartyId;
	const displayName = `${user.firstName} ${user.lastName}`.trim() || user.email;
	await tx.insertInto('parties').values({ id: partyId, tenantId, kind: 'person', displayName }).execute();
	await tx
		.insertInto('party_people')
		.values({
			id: partyId,
			tenantId,
			partyId,
			kind: 'person',
			firstName: user.firstName,
			lastName: user.lastName,
		})
		.execute();
	const email = user.email.trim().toLowerCase();
	if (email) {
		await tx
			.insertInto('party_contact_points')
			.values({
				id: uuid(),
				tenantId,
				partyId,
				channel: 'email',
				context: 'business',
				employmentId: null,
				value: email,
				isPrimary: true,
			})
			.execute();
	}
	await tx.insertInto('party_roles').values({ id: uuid(), tenantId, partyId, role: 'employee' }).execute();
	await tx
		.insertInto('employee_facets')
		.values({
			id: uuid(),
			tenantId,
			partyId,
			userId: user.id,
			jobTitle: user.jobTitle ?? '',
			active: true,
		})
		.execute();
	return partyId;
}
