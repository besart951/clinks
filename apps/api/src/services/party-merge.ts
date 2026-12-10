import type { MergePartiesInput, MergePartiesResponse } from '@clinks/contracts/parties';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import type { LabelId, PartyId, PartyLinkId } from '@clinks/domain/ids';
import type { PartyLink } from '@clinks/domain/party-links';
import { planPartyMerge, reboundEmploymentEntries, type PartyMergePlan } from '@clinks/domain/party-merge';
import type { RoleCheck } from '@clinks/domain/party-roles';
import { roleGrants } from '@clinks/domain/permissions';
import type { LabelGroup } from '@clinks/domain/contact-labels';
import type { AttachmentTarget } from '@clinks/domain/documents';
import { coreModules, type ModuleKey, type Permission } from '@clinks/domain/modules';
import { sql } from 'kysely';
import { uuid } from '../crypto.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import type { Caller, Services } from './context.ts';
import { assertMaySetRolesAndFacets } from './party-guard.ts';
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

			// Serialize competing merges and keep new FK references from joining either party after the snapshot.
			// Newsletter consent uses these locks too, so the proof and active address agree.
			await tx
				.selectFrom('parties')
				.select('id')
				.where('id', 'in', [input.keepId, input.mergeId])
				.orderBy('id')
				.forUpdate()
				.execute();

			// Check every role/facet held by `mergeId` under tenant system scope so callers cannot destroy
			// health/finance facets they lack permission to see or edit.
			await assertMaySetRolesAndFacets(tx, { tenantId, userId: claims.sub }, input.mergeId, check);

			const [keep, merge] = await Promise.all([
				loadPartyAggregate(tx, input.keepId),
				loadPartyAggregate(tx, input.mergeId),
			]);
			if (!keep || !merge) throw new ApiError(404, 'error.ws.not_found');
			const keepUser = keep.facets.employee?.userId;
			const mergeUser = merge.facets.employee?.userId;
			if (keepUser && mergeUser && keepUser !== mergeUser) throw new ApiError(409, 'error.conflict');

			// Every link, also those of a role the caller does not see (the GP of a Spitex client): like the
			// references below, they move to the party that stays instead of leaving with the merged one.
			const linkRows = await asTenantSystem(tx, { tenantId, userId: claims.sub }, () =>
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
			);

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
			const labelIds = [...new Set([...keep.party.labels, ...merge.party.labels])];
			const labelRows = labelIds.length
				? await asTenantSystem(tx, { tenantId, userId: claims.sub }, () =>
						tx
							.selectFrom('contact_labels')
							.innerJoin('contact_label_groups', 'contact_label_groups.id', 'contact_labels.groupId')
							.select(['contact_labels.id', 'contact_labels.groupId', 'contact_label_groups.multiple'])
							.where('contact_labels.id', 'in', labelIds)
							.execute(),
					)
				: [];
			const groupOf = new Map(
				labelRows.map((row) => [row.id as LabelId, { id: row.groupId as LabelGroup['id'], multiple: row.multiple }]),
			);

			const plan = planPartyMerge(keep, merge, links, {
				groupOf: (id) => groupOf.get(id),
			});
			if (!plan.ok) {
				throw new ApiError(400, 'error.validation', { mergeId: 'error.validation' });
			}

			const now = this.#services.now();
			await persistMergePlan(tx, tenantId, input.keepId, input.mergeId, keep, plan, now);
			await asTenantSystem(tx, { tenantId, userId: claims.sub }, async () => {
				await reconcileLinks(tx, { tenantId, mergeId: input.mergeId }, links, plan.links, now);
				await repointReferences(tx, input.keepId, input.mergeId, now);
			});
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

async function persistMergePlan(
	tx: Tx,
	tenantId: string,
	keepId: string,
	mergeId: string,
	keepBefore: Awaited<ReturnType<typeof loadPartyAggregate>> & object,
	plan: Extract<PartyMergePlan, { ok: true }>,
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

	// Reconcile contact points: clear isPrimary on surviving rows first to avoid partial unique index collisions.
	const survivingPointIds = plan.contactPoints.map((item) => item.id);
	await tx
		.deleteFrom('party_contact_points')
		.where('partyId', 'in', [keepId, mergeId])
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
					employmentId: point.employmentId,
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
		.where('partyId', 'in', [keepId, mergeId])
		.$if(survivingAddrIds.length > 0, (qb) => qb.where('id', 'not in', survivingAddrIds))
		.execute();
	if (survivingAddrIds.length > 0) {
		await tx.updateTable('party_addresses').set({ isPrimary: false }).where('id', 'in', survivingAddrIds).execute();
		for (const address of plan.addresses) {
			await tx
				.updateTable('party_addresses')
				.set((eb) => ({
					partyId: keepId,
					employmentId: address.employmentId,
					isPrimary: address.isPrimary,
					revision: eb('revision', '+', 1),
					updatedAt: now,
				}))
				.where('id', '=', address.id)
				.execute();
		}
	}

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
}

/**
 * The `check_party_link` trigger forbids moving a link to another party, so every link touching the merged party is
 * removed and the planned ones that the party that stays does not have yet are inserted.
 */
async function reconcileLinks(
	tx: Tx,
	scope: { tenantId: string; mergeId: string },
	before: readonly PartyLink[],
	planned: readonly PartyLink[],
	now: Date,
) {
	const { tenantId, mergeId } = scope;
	const keyOf = (link: PartyLink) => `${link.partyId}|${link.linkedPartyId}|${link.kind}|${link.role ?? ''}`;
	await tx
		.deleteFrom('party_links')
		.where((eb) => eb.or([eb('partyId', '=', mergeId), eb('linkedPartyId', '=', mergeId)]))
		.execute();
	const kept = new Set(before.filter((link) => link.partyId !== mergeId && link.linkedPartyId !== mergeId).map(keyOf));
	for (const link of planned) {
		if (kept.has(keyOf(link))) continue;
		kept.add(keyOf(link));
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
