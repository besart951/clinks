import type { MergePartiesInput, MergePartiesResponse } from '@clinks/contracts/parties';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import type { LabelId, PartyId, PartyLinkId } from '@clinks/domain/ids';
import { canSetFacet } from '@clinks/domain/party-facets';
import type { PartyLink } from '@clinks/domain/party-links';
import { planPartyMerge, type PartyMergePlan } from '@clinks/domain/party-merge';
import { canSetPartyRole, type PartyRole, type RoleCheck } from '@clinks/domain/party-roles';
import { roleGrants } from '@clinks/domain/permissions';
import {
	coreModules,
	type AttachmentTarget,
	type LabelGroup,
	type ModuleKey,
	type Permission,
} from '@clinks/domain/types';
import { sql } from 'kysely';
import { uuid } from '../crypto.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { loadPartyAggregate } from './party-loader.ts';
import { activeRole } from './permissions.ts';

/**
 * Atomic server-side operations on parties that cross RLS-gated roles/facets or need multi-table referential
 * updates (such as duplicate merging across modules).
 */
export class PartyService {
	readonly #services: Services;

	constructor(services: Services) {
		this.#services = services;
	}

	/**
	 * Atomically merges `input.mergeId` into `input.keepId` within a single tenant-scoped transaction:
	 * combines identity, roles, contact points, addresses, employments, facets, and links, repoints all
	 * workspace references, deletes `mergeId`, and writes an audit entry.
	 */
	async merge(claims: AccessClaims, input: MergePartiesInput, caller: Caller): Promise<MergePartiesResponse> {
		const tenantId = claims.tenant_id;
		if (!tenantId) throw forbidden();
		if (input.keepId === input.mergeId) {
			throw new ApiError(400, 'error.validation', { mergeId: 'error.validation' });
		}

		await inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			const role = await activeRole(tx, tenantId, claims.sub);
			if (!role || !roleGrants(role, 'contacts.write')) throw forbidden();
			const tenant = await tx
				.selectFrom('tenants')
				.select(['enabledModules'])
				.where('id', '=', tenantId)
				.executeTakeFirstOrThrow();
			const modules = new Set<ModuleKey>([...coreModules, ...(tenant.enabledModules as ModuleKey[])]);
			const check: RoleCheck = {
				grants: (permission: Permission) => roleGrants(role, permission),
				booked: (module: ModuleKey) => modules.has(module),
			};

			// Check every role/facet held by `mergeId` under tenant system scope so callers cannot destroy
			// health/finance facets they lack permission to see or edit.
			await assertCallerMayMergeRolesAndFacets(tx, tenantId, claims.sub, input.mergeId, check);

			const [keep, merge] = await Promise.all([
				loadPartyAggregate(tx, input.keepId),
				loadPartyAggregate(tx, input.mergeId),
			]);
			if (!keep || !merge) throw new ApiError(404, 'error.ws.not_found');

			const [linkRows, groupRows] = await Promise.all([
				tx
					.selectFrom('party_links')
					.selectAll()
					.where((eb) =>
						eb.or([
							eb('partyId', 'in', [input.keepId, input.mergeId]),
							eb('linkedPartyId', 'in', [input.keepId, input.mergeId]),
						]),
					)
					.execute(),
				tx.selectFrom('contact_label_groups').select(['id', 'multiple']).execute(),
			]);

			const links: PartyLink[] = linkRows.map((row) => ({
				id: row.id as PartyLinkId,
				tenantId: row.tenantId as PartyLink['tenantId'],
				revision: row.revision,
				createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
				updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
				partyId: row.partyId as PartyId,
				linkedPartyId: row.linkedPartyId as PartyId,
				kind: row.kind,
				role: row.role,
				note: row.note,
			}));
			const groups = new Map<LabelId | string, Pick<LabelGroup, 'id' | 'multiple'>>(
				groupRows.map((group) => [group.id, { id: group.id as LabelGroup['id'], multiple: group.multiple }]),
			);
			const allLabels =
				keep.party.labels.length || merge.party.labels.length
					? await tx
							.selectFrom('contact_labels')
							.select(['id', 'groupId'])
							.where('id', 'in', [...new Set([...keep.party.labels, ...merge.party.labels])])
							.execute()
					: [];
			const groupOf = new Map(allLabels.map((label) => [label.id as LabelId, groups.get(label.groupId)]));

			const plan = planPartyMerge(keep, merge, links, {
				groupOf: (id) => groupOf.get(id),
			});
			if (!plan.ok) {
				throw new ApiError(400, 'error.validation', { mergeId: 'error.validation' });
			}

			const now = this.#services.now();
			await persistMergePlan(tx, tenantId, input.keepId, input.mergeId, keep, plan, links, now);
			await asTenantSystem(tx, { tenantId, userId: claims.sub }, () =>
				repointReferences(tx, input.keepId, input.mergeId, now),
			);
			await tx.deleteFrom('parties').where('id', '=', input.mergeId).execute();
			await audit(
				tx,
				{
					action: 'party.merged',
					actorId: claims.sub,
					tenantId,
					target: input.keepId,
					meta: { mergedId: input.mergeId },
				},
				caller,
			);
		});

		return { partyId: input.keepId, mergedId: input.mergeId };
	}
}

async function assertCallerMayMergeRolesAndFacets(
	tx: Tx,
	tenantId: string,
	userId: string,
	mergeId: string,
	check: RoleCheck,
) {
	const hiddenForbidden = await asTenantSystem(tx, { tenantId, userId }, async () => {
		const [roles, hasClient, hasPatient, hasEmployee, hasFinance, hasReferrer] = await Promise.all([
			tx.selectFrom('party_roles').select('role').where('partyId', '=', mergeId).execute(),
			tx.selectFrom('client_facets').select('id').where('partyId', '=', mergeId).executeTakeFirst(),
			tx.selectFrom('patient_facets').select('id').where('partyId', '=', mergeId).executeTakeFirst(),
			tx.selectFrom('employee_facets').select('id').where('partyId', '=', mergeId).executeTakeFirst(),
			tx.selectFrom('finance_facets').select('id').where('partyId', '=', mergeId).executeTakeFirst(),
			tx.selectFrom('referrer_facets').select('id').where('partyId', '=', mergeId).executeTakeFirst(),
		]);
		for (const entry of roles) {
			if (!canSetPartyRole(entry.role as PartyRole, check)) return true;
		}
		if (hasClient && !canSetFacet('client', check)) return true;
		if (hasPatient && !canSetFacet('patient', check)) return true;
		if (hasEmployee && !canSetFacet('employee', check)) return true;
		if (hasFinance && !canSetFacet('finance', check)) return true;
		if (hasReferrer && !canSetFacet('referrer', check)) return true;
		return false;
	});
	if (hiddenForbidden) throw forbidden();
}

async function persistMergePlan(
	tx: Tx,
	tenantId: string,
	keepId: string,
	mergeId: string,
	keepBefore: Awaited<ReturnType<typeof loadPartyAggregate>> & object,
	plan: Extract<PartyMergePlan, { ok: true }>,
	beforeLinks: readonly PartyLink[],
	now: Date,
) {
	await tx
		.updateTable('parties')
		.set((eb) => ({
			displayName: plan.party.displayName,
			language: plan.party.language,
			notes: plan.party.notes,
			labels: JSON.stringify(plan.party.labels) as never,
			newsletter: plan.party.newsletter ?? 'none',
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

	// Reconcile employments BEFORE contact points/addresses so employment FK targets stay valid.
	const survivingEmpIds = plan.employments.map((item) => item.id);
	const survivingEmpSet = new Set<string>(survivingEmpIds);
	await tx
		.deleteFrom('party_employments')
		.where((eb) => eb.or([eb('personPartyId', '=', mergeId), eb('organizationPartyId', '=', mergeId)]))
		.$if(survivingEmpIds.length > 0, (qb) => qb.where('id', 'not in', survivingEmpIds))
		.execute();
	if (survivingEmpIds.length > 0) {
		await tx.updateTable('party_employments').set({ isPrimary: false }).where('id', 'in', survivingEmpIds).execute();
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

	// Reconcile contact points: clear isPrimary on surviving rows first to avoid partial unique index collisions.
	const survivingPointIds = plan.contactPoints.map((item) => item.id);
	await tx
		.deleteFrom('party_contact_points')
		.where('partyId', '=', mergeId)
		.$if(survivingPointIds.length > 0, (qb) => qb.where('id', 'not in', survivingPointIds))
		.execute();
	if (survivingPointIds.length > 0) {
		await tx
			.updateTable('party_contact_points')
			.set({ isPrimary: false })
			.where('id', 'in', survivingPointIds)
			.execute();
		for (const point of plan.contactPoints) {
			await tx
				.updateTable('party_contact_points')
				.set((eb) => ({
					partyId: keepId,
					employmentId: point.employmentId && survivingEmpSet.has(point.employmentId) ? point.employmentId : null,
					isPrimary: point.isPrimary,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('id', '=', point.id)
				.execute();
		}
	}

	// Reconcile addresses identically.
	const survivingAddrIds = plan.addresses.map((item) => item.id);
	await tx
		.deleteFrom('party_addresses')
		.where('partyId', '=', mergeId)
		.$if(survivingAddrIds.length > 0, (qb) => qb.where('id', 'not in', survivingAddrIds))
		.execute();
	if (survivingAddrIds.length > 0) {
		await tx.updateTable('party_addresses').set({ isPrimary: false }).where('id', 'in', survivingAddrIds).execute();
		for (const address of plan.addresses) {
			await tx
				.updateTable('party_addresses')
				.set((eb) => ({
					partyId: keepId,
					employmentId: address.employmentId && survivingEmpSet.has(address.employmentId) ? address.employmentId : null,
					isPrimary: address.isPrimary,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('id', '=', address.id)
				.execute();
		}
	}

	// Reconcile all 5 facets (delete merge's rows first to avoid unique userId conflicts on employee_facets).
	await Promise.all([
		tx.deleteFrom('client_facets').where('partyId', '=', mergeId).execute(),
		tx.deleteFrom('patient_facets').where('partyId', '=', mergeId).execute(),
		tx.deleteFrom('employee_facets').where('partyId', '=', mergeId).execute(),
		tx.deleteFrom('finance_facets').where('partyId', '=', mergeId).execute(),
		tx.deleteFrom('referrer_facets').where('partyId', '=', mergeId).execute(),
	]);

	if (plan.facets.client) {
		const f = plan.facets.client;
		if (keepBefore.facets.client) {
			await tx
				.updateTable('client_facets')
				.set((eb) => ({
					status: f.status,
					ahvNumber: f.ahvNumber,
					insuranceNumber: f.insuranceNumber,
					billingMode: f.billingMode,
					careLevel: f.careLevel,
					klvNote: f.klvNote,
					region: f.region,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('partyId', '=', keepId)
				.execute();
		} else {
			await tx
				.insertInto('client_facets')
				.values({
					id: uuid(),
					tenantId,
					partyId: keepId,
					status: f.status,
					ahvNumber: f.ahvNumber,
					insuranceNumber: f.insuranceNumber,
					billingMode: f.billingMode,
					careLevel: f.careLevel,
					klvNote: f.klvNote,
					region: f.region,
					createdAt: now,
					updatedAt: now,
				})
				.execute();
		}
	}

	if (plan.facets.patient) {
		const f = plan.facets.patient;
		if (keepBefore.facets.patient) {
			await tx
				.updateTable('patient_facets')
				.set((eb) => ({
					ahvNumber: f.ahvNumber,
					insuranceNumber: f.insuranceNumber,
					billingMode: f.billingMode,
					referralNote: f.referralNote,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('partyId', '=', keepId)
				.execute();
		} else {
			await tx
				.insertInto('patient_facets')
				.values({
					id: uuid(),
					tenantId,
					partyId: keepId,
					ahvNumber: f.ahvNumber,
					insuranceNumber: f.insuranceNumber,
					billingMode: f.billingMode,
					referralNote: f.referralNote,
					createdAt: now,
					updatedAt: now,
				})
				.execute();
		}
	}

	if (plan.facets.employee) {
		const f = plan.facets.employee;
		if (keepBefore.facets.employee) {
			await tx
				.updateTable('employee_facets')
				.set((eb) => ({
					userId: f.userId,
					employeeNumber: f.employeeNumber,
					jobTitle: f.jobTitle,
					department: f.department,
					weeklyTargetMinutes: f.weeklyTargetMinutes,
					active: f.active,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('partyId', '=', keepId)
				.execute();
		} else {
			await tx
				.insertInto('employee_facets')
				.values({
					id: uuid(),
					tenantId,
					partyId: keepId,
					userId: f.userId,
					employeeNumber: f.employeeNumber,
					jobTitle: f.jobTitle,
					department: f.department,
					weeklyTargetMinutes: f.weeklyTargetMinutes,
					active: f.active,
					createdAt: now,
					updatedAt: now,
				})
				.execute();
		}
	}

	if (plan.facets.finance) {
		const f = plan.facets.finance;
		if (keepBefore.facets.finance) {
			await tx
				.updateTable('finance_facets')
				.set((eb) => ({
					debtorNumber: f.debtorNumber,
					creditorNumber: f.creditorNumber,
					iban: f.iban,
					paymentTermDays: f.paymentTermDays,
					vatNumber: f.vatNumber,
					billingMode: f.billingMode,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('partyId', '=', keepId)
				.execute();
		} else {
			await tx
				.insertInto('finance_facets')
				.values({
					id: uuid(),
					tenantId,
					partyId: keepId,
					debtorNumber: f.debtorNumber,
					creditorNumber: f.creditorNumber,
					iban: f.iban,
					paymentTermDays: f.paymentTermDays,
					vatNumber: f.vatNumber,
					billingMode: f.billingMode,
					createdAt: now,
					updatedAt: now,
				})
				.execute();
		}
	}

	if (plan.facets.referrer) {
		const f = plan.facets.referrer;
		if (keepBefore.facets.referrer) {
			await tx
				.updateTable('referrer_facets')
				.set((eb) => ({
					glnNumber: f.glnNumber,
					zsrNumber: f.zsrNumber,
					specialty: f.specialty,
					institution: f.institution,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('partyId', '=', keepId)
				.execute();
		} else {
			await tx
				.insertInto('referrer_facets')
				.values({
					id: uuid(),
					tenantId,
					partyId: keepId,
					glnNumber: f.glnNumber,
					zsrNumber: f.zsrNumber,
					specialty: f.specialty,
					institution: f.institution,
					createdAt: now,
					updatedAt: now,
				})
				.execute();
		}
	}

	// Reconcile links: `check_party_link` trigger forbids updating party_id/linked_party_id, so remove all links
	// touching mergeId and insert only repointed links that don't already exist unchanged on keepId.
	await tx
		.deleteFrom('party_links')
		.where((eb) => eb.or([eb('partyId', '=', mergeId), eb('linkedPartyId', '=', mergeId)]))
		.execute();
	const unchangedKeys = new Set(
		beforeLinks
			.filter((link) => link.partyId !== mergeId && link.linkedPartyId !== mergeId)
			.map((link) => `${link.partyId}|${link.linkedPartyId}|${link.kind}|${link.role ?? ''}`),
	);
	for (const link of plan.links) {
		const key = `${link.partyId}|${link.linkedPartyId}|${link.kind}|${link.role ?? ''}`;
		if (unchangedKeys.has(key)) continue;
		unchangedKeys.add(key);
		await tx
			.insertInto('party_links')
			.values({
				id: uuid(),
				tenantId,
				partyId: link.partyId,
				linkedPartyId: link.linkedPartyId,
				kind: link.kind,
				role: link.role,
				note: link.note,
				createdAt: now,
				updatedAt: now,
			})
			.execute();
	}
}

async function repointReferences(tx: Tx, keepId: string, mergeId: string, now: Date) {
	await sql`select set_config('clinks.merging_party', 'on', true)`.execute(tx);
	await Promise.all([
		tx
			.updateTable('appointments')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('invoices')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('tasks')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('mails')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx.updateTable('mailOutbox').set({ partyId: keepId }).where('partyId', '=', mergeId).execute(),
		tx
			.updateTable('prescriptions')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('physio_notes')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('spitex_notes')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('spitex_visit_needs')
			.set((eb) => ({ partyId: keepId, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', mergeId)
			.execute(),
		tx
			.updateTable('contact_comments')
			.set((eb) => ({
				target: JSON.stringify({ kind: 'party', id: keepId }) as never,
				revision: eb('revision', '+', 1),
				updatedAt: now,
			}))
			.where(sql<boolean>`target->>'kind' = 'party' AND target->>'id' = ${mergeId}`)
			.execute(),
	]);
	await sql`select set_config('clinks.merging_party', '', true)`.execute(tx);

	// `newsletter_consents` is an append-only ledger (`clinks_api` has SELECT + INSERT only); preserve history on
	// `keepId` by copying entries before `DELETE FROM parties` cascades the old rows away.
	const mergeConsents = await tx
		.selectFrom('newsletterConsents')
		.select(['tenantId', 'status', 'source', 'consentText', 'note', 'ipHash', 'actorId', 'campaignId', 'createdAt'])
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

	const docs = await tx
		.selectFrom('documents')
		.select(['id', 'targets'])
		.where(sql<boolean>`targets @> ${JSON.stringify([{ kind: 'party', id: mergeId }])}::jsonb`)
		.execute();
	for (const doc of docs) {
		const seen = new Set<string>();
		const next: AttachmentTarget[] = [];
		for (const target of doc.targets as AttachmentTarget[]) {
			const repointed: AttachmentTarget =
				target.kind === 'party' && target.id === mergeId ? { kind: 'party', id: keepId as PartyId } : target;
			const key = `${repointed.kind}:${repointed.id}`;
			if (seen.has(key)) continue;
			seen.add(key);
			next.push(repointed);
		}
		await tx
			.updateTable('documents')
			.set((eb) => ({ targets: JSON.stringify(next) as never, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('id', '=', doc.id)
			.execute();
	}
}
