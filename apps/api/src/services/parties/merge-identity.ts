import { type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import type { MergeWrite } from './merge-write.ts';

export async function mergeIdentity(tx: Tx, { keepId, plan, now }: MergeWrite) {
	await tx
		.updateTable('parties')
		.set((eb) => ({
			displayName: plan.party.displayName,
			language: plan.party.language,
			notes: plan.party.notes,
			labels: JSON.stringify(plan.party.labels),
			newsletter: plan.party.newsletter ?? 'none',
			newsletterEmail: plan.party.newsletterEmail ?? null,
			newsletterConsentAt: plan.party.newsletterConsentAt ? new Date(plan.party.newsletterConsentAt) : null,
			reminders: plan.party.reminders,
			revision: eb('revision', '+', 1),
			updatedAt: now,
		}))
		.where('id', '=', keepId)
		.execute();

	if (plan.identity.kind === 'person') {
		const { person } = plan.identity;
		await tx
			.updateTable('party_people')
			.set((eb) => ({
				firstName: person.firstName,
				lastName: person.lastName,
				salutation: person.salutation,
				title: person.title,
				birthday: person.birthday,
				gender: person.gender,
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where('partyId', '=', keepId)
			.execute();
	} else {
		const { organization } = plan.identity;
		await tx
			.updateTable('party_organizations')
			.set((eb) => ({
				name: organization.name,
				legalForm: organization.legalForm,
				uidNumber: organization.uidNumber,
				vatNumber: organization.vatNumber,
				industry: organization.industry,
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where('partyId', '=', keepId)
			.execute();
	}
}

export async function mergeRoles(tx: Tx, { tenantId, keepId, mergeId, keepBefore, plan, now }: MergeWrite) {
	// Reconcile roles: insert missing roles on keepId, remove mergeId's roles.
	const keepRoleSet = new Set(keepBefore.roles.map((r) => r.role));
	for (const entry of plan.roles) {
		if (keepRoleSet.has(entry.role)) continue;
		await tx
			.insertInto('party_roles')
			.values({
				id: uuid(),
				tenantId,
				partyId: keepId,
				role: entry.role,
				status: entry.status,
				createdAt: now,
				updatedAt: now,
			})
			.execute();
	}
	await tx.deleteFrom('party_roles').where('partyId', '=', mergeId).execute();
}
