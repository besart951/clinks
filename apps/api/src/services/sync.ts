import { requestVacation } from './vacations.ts';
import { reserveStaff } from './staff-lock.ts';
import { assertPhysioIssuable } from './physio-billing.ts';
import { checkInvoiceAppointments, checkVisitInvoiceLink } from './visit-billing.ts';
import { invoiceFromRow } from './invoice-rows.ts';
import { boundToRecipient, missingTariffCase, tariffLineValid } from '@clinks/domain/physio-billing';
import type { Invoice, InvoiceLine } from '@clinks/domain/invoices';
import { writeValidationIssues } from '@clinks/contracts/schemas';
import { canPlanNeed, canPlanVisit, isClientStatus } from '@clinks/domain/client-status';
import { orderNoticeKey } from '@clinks/domain/order-notice';
import { coreModules } from '@clinks/domain/modules';
import { startOfWeek } from '@clinks/domain/dates';
import { workspaceSchemas } from '@clinks/contracts/workspace-schemas';
import type { SyncWriteRequest } from '@clinks/contracts/sync';
import { asTenantSystem, inScope, type Tx } from '@clinks/db/scope';
import { roleGrants } from '@clinks/domain/permissions';
import {
	canSeePartyRole,
	canSetPartyRole,
	isPartyRole,
	partyRoleAccess,
	type RoleCheck,
} from '@clinks/domain/party-roles';
import { canSetFacet, type FacetKey } from '@clinks/domain/party-facets';
import { computePartyDisplayName } from '@clinks/domain/party';
import { isAddressContext } from '@clinks/domain/party-addresses';
import { isContactPointChannel, isContactPointContext } from '@clinks/domain/party-contact-points';
import { checkContactLabels, type LabelProblem } from '@clinks/domain/contact-labels';
import type { LabelGroupId, LabelId } from '@clinks/domain/ids';
import { assertMayRemoveParty } from './party-guard.ts';
import { enforceRateLimit } from '../rate-limit.ts';
import { activeRole, permissionModule } from './permissions.ts';
import { labelOptions } from './label-options.ts';
import { storeDocument } from './files.ts';
import { uploadToFields } from '@clinks/sync-schema/mapping';
import { isSyncedTable, syncedTables, type Column, type SyncedTableName } from '@clinks/sync-schema/tables';
import type { ProductTranslationKey } from '@clinks/i18n-types';
import { z } from 'zod';
import { sql } from 'kysely';
import { extendVisitRules } from './visit-rules.ts';
import { appointmentChanged, mailedFromFields } from './appointment-mail.ts';
import { ApiError, forbidden } from '../errors.ts';
import type { AccessClaims } from '../tokens.ts';
import { audit } from './audit.ts';
import { careTables, careWrite } from './care-services.ts';
import { careRecordWrite, checkVisit } from './care-record.ts';
import { PlanWrites } from './plan-writes.ts';
import { InvoiceArchive } from './invoice-archive.ts';
import type { Caller, Services } from './context.ts';

type Fields = { [field: string]: unknown };

/** A foreign key refused the write: a missing reference (23503), or since PostgreSQL 18 a restricted delete (23001). */
const restricted: ReadonlySet<string> = new Set(['23001', '23503']);

/**
 * Applies the PowerSync upload queue. Each request is one local transaction of a client; it is checked
 * (table, columns, permission, domain rules) and written in one database transaction with its audit
 * entries. Changes come back to every device through the sync streams.
 *
 * Conflicts: the server keeps no locks; each write replaces the fields it carries (last write wins per
 * field) and raises the revision.
 */
export class SyncService {
	readonly #services: Services;
	readonly #archive: InvoiceArchive;

	constructor(services: Services) {
		this.#services = services;
		this.#archive = new InvoiceArchive(services);
	}

	async write(
		claims: AccessClaims,
		request: SyncWriteRequest,
		caller: Caller,
		mode: 'upload' | 'import' = 'upload',
	): Promise<{ applied: number }> {
		const tenantId = claims.tenant_id;
		if (!tenantId) throw forbidden();
		await inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			const deferred: { table: SyncedTableName; fields: Fields }[] = [];
			const role = await activeRole(tx, tenantId, claims.sub);
			if (!role) throw forbidden();
			if (mode === 'import') {
				if (!roleGrants(role, 'settings.manage')) throw forbidden();
				await enforceRateLimit(this.#services.limiter, 'sync-import:' + tenantId + ':' + claims.sub, 120);
				if (request.ops.some((op) => op.table === 'spitex_visit_needs'))
					await sql`select set_config('clinks.import_visit_snapshot','on',true)`.execute(tx);
			}
			const entitlements = await tx
				.selectFrom('tenants')
				.select(['enabledModules', 'timeZone'])
				.where('id', '=', tenantId)
				.executeTakeFirst();
			const modules = new Set([...coreModules, ...(entitlements?.enabledModules ?? [])]);
			const plan = new PlanWrites(
				this.#services,
				{ tenantId, userId: claims.sub, timeZone: entitlements?.timeZone ?? 'Europe/Zurich' },
				role,
			);
			for (const op of request.ops) {
				if (!isSyncedTable(op.table)) throw new ApiError(400, 'error.validation', { table: 'error.ws.not_found' });
				const table = op.table;
				const permission = syncedTables[table].write;
				const mod = permission && permissionModule(permission);
				if (!roleGrants(role, permission) || (mod && !modules.has(mod))) throw forbidden();
				if (op.data?.tenant_id !== undefined && op.data.tenant_id !== tenantId) throw forbidden();
				const roleCheck: RoleCheck = {
					grants: (permission) => roleGrants(role, permission),
					booked: (module) => modules.has(module),
				};
				const facet = facetForTable(table);
				if (facet && !canSetFacet(facet, roleCheck)) throw forbidden();
				if (table === 'parties' && op.op === 'DELETE')
					await assertMayRemoveParty(tx, { tenantId, userId: claims.sub }, op.id, roleCheck);
				if (table === 'party_roles' && (await partyRoleWrite(tx, op, roleCheck)) === 'skip') continue;
				if (table === 'contact_label_groups' || table === 'contact_labels')
					await labelCatalogWrite(tx, table, op, roleCheck);
				if (mode === 'upload') await checkPlannable(tx, table, op);
				if (table === 'party_links') await partyLinkWrite(tx, op, roleCheck);
				if (table === 'vacation_requests') {
					if (op.op !== 'PUT' || mode !== 'upload') throw forbidden();
					const { fields, unknown } = uploadToFields(table, op.data ?? {});
					if (unknown.length || (op.data?.status && op.data.status !== 'pending')) throw forbidden();
					await requestVacation(tx, { tenantId, userId: claims.sub }, op.id, fields, caller);
					continue;
				}
				if (workTimeTables.has(table)) {
					const target =
						table === 'work_time_weeks'
							? await tx.selectFrom('work_time_weeks').select('userId').where('id', '=', op.id).executeTakeFirst()
							: null;
					await reserveStaff(tx, tenantId, [target?.userId ?? claims.sub]);
				}
				const decides =
					workTimeTables.has(table) && (await workTimeWrite(tx, table, op, roleCheck, claims.sub)) === 'decide';
				const careDecision =
					careTables.has(table) &&
					(await careWrite(
						tx,
						table,
						op,
						roleCheck,
						{ tenantId, userId: claims.sub, timeZone: entitlements?.timeZone ?? 'Europe/Zurich' },
						await storedAndMerged(tx, table, op),
					));
				if (table === 'vital_signs' || table === 'wound_entries') {
					const { stored, merged } = await storedAndMerged(tx, table, op);
					await careRecordWrite(
						tx,
						table,
						{ check: roleCheck, userId: claims.sub },
						{ stored, merged: op.op === 'DELETE' ? null : merged },
					);
				}
				const action = await this.#apply(
					tx,
					{ tenantId, userId: claims.sub, plan, roleCheck },
					table,
					careDecision === 'outside' ? { ...op, data: { ...op.data, outside_order: true } } : op,
					mode === 'import' ? deferred : null,
				);
				if (decides)
					await tx
						.updateTable('work_time_weeks')
						.set({ decidedBy: claims.sub, decidedAt: this.#services.now() })
						.where('id', '=', op.id)
						.execute();
				if (careDecision === 'decide')
					await tx
						.updateTable('care_months')
						.set({ releasedBy: claims.sub, releasedAt: this.#services.now() })
						.where('id', '=', op.id)
						.execute();
				if (action && syncedTables[table].audit)
					await audit(
						tx,
						{ action: `${syncedTables[table].audit}.${action}`, actorId: claims.sub, tenantId, target: op.id },
						caller,
					);
			}
			for (const { table, fields } of deferred) {
				await checkReferences(tx, { tenantId, userId: claims.sub }, table, fields);
				if (table === 'invoices') await checkInvoiceAppointments(tx, fields, null);
			}
			await plan.record(tx);
		}).catch((error: unknown) => {
			const code = (error as { code?: string }).code;
			if (code === '42501') throw forbidden();
			// A missing reference, a record others still need, or a second row where one is allowed (the same link twice).
			if (restricted.has(code ?? '') || code === '23505' || code === '23P01') throw new ApiError(409, 'error.conflict');
			if (code === '23502' || code === '23514' || code?.startsWith('22')) throw new ApiError(400, 'error.validation');
			throw error;
		});
		return { applied: request.ops.length };
	}

	async #apply(
		tx: Tx,
		scope: { tenantId: string; userId: string; plan: PlanWrites; roleCheck: RoleCheck },
		table: SyncedTableName,
		op: SyncWriteRequest['ops'][number],
		deferred: { table: SyncedTableName; fields: Fields }[] | null,
	) {
		const clinical = table === 'physio_notes' || table === 'spitex_notes';
		if (clinical && op.op !== 'PUT') throw forbidden();
		if (op.op === 'DELETE') return this.#applyDelete(tx, scope, table, op.id);
		const { fields, unknown } = uploadToFields(table, op.data ?? {});
		if (unknown.length)
			throw new ApiError(
				400,
				'error.validation',
				Object.fromEntries(unknown.map((name) => [name, 'error.validation'])),
			);
		const existing = await tx.selectFrom(table).selectAll().where('id', '=', op.id).forUpdate().executeTakeFirst();
		// A patch for a row that is gone (deleted elsewhere) has nothing left to change.
		if ((op.op === 'PATCH' && !existing) || (deferred && existing)) return null;
		// PowerSync can omit null columns on insert.
		const stored = dbToFields(table, existing ?? {});
		const merged = { ...stored, ...fields };
		validate(table, merged, existing ? stored : undefined);
		if ((table === 'party_people' || table === 'party_organizations') && merged.partyId !== op.id) {
			throw new ApiError(400, 'error.validation', { partyId: 'error.validation' });
		}
		await checkPartyKinds(tx, table, merged);
		const check = this.#enforceWriteInvariants(scope, table, op.op, existing, fields, merged);
		if (check === 'skip') return null;
		const editableInvoice =
			table === 'invoices' && (!existing || stored.status === 'draft' || stored.status === 'cancelled');
		// A patch can change only the recipient or the case. Check both ends against the resulting invoice.
		const references = editableInvoice ? merged : fields;
		if (deferred) deferred.push({ table, fields: references });
		else await checkReferences(tx, { tenantId: scope.tenantId, userId: scope.userId }, table, references);
		if (editableInvoice) {
			if (missingTariffCase(merged as Pick<Invoice, 'kind' | 'lines' | 'physioCase'>))
				throw new ApiError(400, 'error.ws.physio.case_required');
			if (!deferred) await checkInvoiceAppointments(tx, merged, { check: scope.roleCheck, id: op.id });
		}
		if (
			!deferred &&
			table === 'appointments' &&
			merged.kind === 'spitex' &&
			merged.billedInvoiceId !== stored.billedInvoiceId &&
			(merged.billedInvoiceId || stored.billedInvoiceId)
		)
			await checkVisitInvoiceLink(tx, scope.roleCheck, op.id, merged);
		if (table === 'parties' && Array.isArray(fields.labels))
			await checkLabels(tx, op.id, (existing?.labels ?? []) as LabelId[], fields.labels as LabelId[]);
		if (table === 'campaigns' && Array.isArray(fields.audienceLabels))
			await checkCampaignLabels(tx, (existing?.audienceLabels ?? []) as LabelId[], fields.audienceLabels as LabelId[]);
		const existingVisitIds =
			table === 'spitex_visit_needs' && !deferred
				? new Set(
						(await tx.selectFrom('appointments').select('id').where('seriesId', '=', op.id).execute()).map((row) =>
							String(row.id),
						),
					)
				: null;
		await demoteConflictingPrimaries(tx, table, op.id, merged, this.#services.now());
		const action = await this.#persistRow(tx, scope, table, op, existing, fields, merged);
		await syncClientStatus(tx, table, op.id, merged, this.#services.now());
		await syncDisplayName(tx, table, merged, this.#services.now());
		// Imports bring old and future appointments at once: they confirm nothing.
		if (table === 'appointments' && !deferred)
			await this.#appointmentChanged(tx, scope.tenantId, op.id, existing, merged);
		if (existingVisitIds) {
			const generated = await tx
				.selectFrom('appointments')
				.selectAll()
				.where('tenantId', '=', scope.tenantId)
				.where('kind', '=', 'spitex')
				.where('seriesId', '=', op.id)
				.execute();
			const visits = await extendVisitRules(
				tx,
				{ ...scope, services: this.#services },
				op.id,
				generated.filter((v) => !existingVisitIds.has(v.id)),
			);
			for (const visit of visits) {
				await this.#appointmentChanged(tx, scope.tenantId, visit.id, undefined, dbToFields('appointments', visit));
			}
		}
		return action;
	}

	#appointmentChanged(tx: Tx, tenantId: string, id: string, before: Fields | undefined, after: Fields | null) {
		return appointmentChanged(
			tx,
			this.#services,
			tenantId,
			before ? mailedFromFields(id, dbToFields('appointments', before)) : null,
			after ? mailedFromFields(id, after) : null,
		);
	}

	async #applyDelete(tx: Tx, scope: { tenantId: string; plan: PlanWrites }, table: SyncedTableName, id: string) {
		const { plan } = scope;
		const row = await tx.selectFrom(table).selectAll().where('id', '=', id).executeTakeFirst();
		const stored = row ? dbToFields(table, row) : null;
		if (table === 'tasks' && stored?.reportVisitId) throw forbidden();
		if (table === 'campaigns' && stored && !['draft', 'review'].includes(String(stored.status))) throw forbidden();
		plan.check(table, 'DELETE', stored, null);
		if (stored) await plan.changing(tx, table, id, stored, null);
		const deleted = await tx
			.deleteFrom(table)
			.where('id', '=', id)
			.executeTakeFirst()
			.catch((error: unknown) => {
				// Invoices and clinical records keep their party (a restricting foreign key): say so instead of «conflict».
				if (table === 'parties' && restricted.has((error as { code?: string }).code ?? ''))
					throw new ApiError(409, 'error.ws.party_in_use');
				throw error;
			});
		if (table === 'appointments' && row) await this.#appointmentChanged(tx, scope.tenantId, id, row, null);
		return deleted.numDeletedRows > 0n ? 'deleted' : null;
	}

	#enforceWriteInvariants(
		scope: { userId: string; plan: PlanWrites },
		table: SyncedTableName,
		op: SyncWriteRequest['ops'][number]['op'],
		existing: Fields | undefined,
		fields: Fields,
		merged: Fields,
	): 'apply' | 'skip' {
		if ((table === 'physio_notes' || table === 'spitex_notes') && existing) {
			const saved = dbToFields(table, existing);
			if (Object.entries(fields).some(([key, value]) => saved[key] !== value)) throw forbidden();
			return 'skip';
		}
		const stored = existing ? dbToFields(table, existing) : null;
		if (table === 'tasks' && stored?.reportVisitId) {
			if (
				op !== 'PATCH' ||
				stored.reportRecipientId !== scope.userId ||
				Object.keys(fields).some((field) => field !== 'status' && field !== 'order') ||
				(stored.status === 'done' && merged.status !== 'done')
			)
				throw forbidden();
		}
		scope.plan.check(table, op, stored, merged);
		// Putting a release that exists changes nothing.
		if (table === 'spitex_week_releases' && existing) return 'skip';
		if (
			(table.endsWith('_comments') || table.endsWith('_notes')) &&
			fields.authorId !== undefined &&
			fields.authorId !== (existing?.authorId ?? scope.userId)
		)
			throw forbidden();
		if (
			table === 'documents' &&
			fields.uploadedBy !== undefined &&
			fields.uploadedBy !== (existing?.uploadedBy ?? scope.userId)
		)
			throw forbidden();
		// Once approved, a campaign's content is what was approved: back to draft first (withdraw) to change it.
		if (table === 'campaigns' && stored && !['draft', 'review'].includes(String(stored.status))) throw forbidden();
		// Only «Senden» files a mail under Gesendet: a new row or a mail from another folder cannot become sent via sync.
		if (table === 'mails' && merged.folder === 'sent' && stored?.folder !== 'sent') throw forbidden();
		if (
			table === 'notifications' &&
			existing &&
			Object.keys(fields).some((key) => key !== 'read' && fields[key] !== dbToFields(table, existing)[key])
		)
			throw forbidden();
		// Only the tenant review can create a renewal notice. Recipients can still sync read receipts.
		if (
			table === 'notifications' &&
			!existing &&
			workspaceSchemas.notifications.parse(merged).message.key === orderNoticeKey
		)
			throw forbidden();
		if (
			table === 'invoices' &&
			stored &&
			stored.partyId !== merged.partyId &&
			boundToRecipient(stored as Pick<Invoice, 'appointmentIds' | 'physioCase' | 'lines'>)
		)
			throw new ApiError(400, 'error.ws.invoice.recipient_mismatch');
		// Tariff lines are recomputed: a known code, its points and points × value rounded to 5 Rappen.
		if (table === 'invoices' && Array.isArray(merged.lines) && !(merged.lines as InvoiceLine[]).every(tariffLineValid))
			throw new ApiError(400, 'error.ws.physio.line_amount', { lines: 'error.ws.physio.line_amount' });
		return 'apply';
	}

	async #persistRow(
		tx: Tx,
		scope: { tenantId: string; userId: string; plan: PlanWrites },
		table: SyncedTableName,
		op: SyncWriteRequest['ops'][number],
		existing: Fields | undefined,
		fields: Fields,
		merged: Fields,
	) {
		const now = this.#services.now();
		const stored = existing ? dbToFields(table, existing) : null;
		const values = fieldsToDb(table, op.op === 'PUT' ? merged : fields);
		if (
			table === 'documents' &&
			(fields.dataUrl !== undefined || fields.size !== undefined || fields.mimeType !== undefined)
		)
			Object.assign(values, await storeDocument(tx, this.#services, scope, op.id, merged, existing?.dataUrl));
		await scope.plan.changing(tx, table, op.id, stored, merged);
		try {
			if (existing) {
				await tx
					.updateTable(table)
					.set({ ...values, revision: (existing.revision as number) + 1, updatedAt: now })
					.where('id', '=', op.id)
					.execute();
			} else {
				await tx
					.insertInto(table)
					.values({ ...values, id: op.id, tenantId: scope.tenantId, revision: 1, createdAt: now, updatedAt: now })
					.execute();
			}
		} catch (error) {
			// The key violates a unique constraint (e.g. id owned by another tenant via RLS, or unique column conflict).
			if ((error as { code?: string }).code === '23505') throw new ApiError(409, 'error.conflict');
			throw error;
		}
		// Issued now: a physio invoice passes its check, then the PDF/A is archived with it, in the same transaction.
		if (table === 'invoices' && (stored?.status ?? 'draft') === 'draft' && merged.status !== 'draft') {
			const row = await tx.selectFrom('invoices').selectAll().where('id', '=', op.id).executeTakeFirstOrThrow();
			await assertPhysioIssuable(tx, scope.tenantId, invoiceFromRow(row));
			await this.#archive.issue(tx, scope, op.id);
		}
		return existing ? 'updated' : 'created';
	}
}

/** A reference must point into the same tenant; foreign keys alone would accept another tenant's id. */
const tableToFacet: { readonly [K in SyncedTableName]?: FacetKey } = {
	client_facets: 'client',
	patient_facets: 'patient',
	employee_facets: 'employee',
	finance_facets: 'finance',
	referrer_facets: 'referrer',
};

function facetForTable(table: SyncedTableName): FacetKey | undefined {
	return tableToFacet[table];
}

async function checkPartyKinds(tx: Tx, table: SyncedTableName, fields: Fields) {
	async function profile(table: 'party_people' | 'party_organizations', field: string) {
		const row = await tx.selectFrom(table).select('id').where('partyId', '=', String(fields[field])).executeTakeFirst();
		if (!row) throw new ApiError(400, 'error.validation', { [field]: 'error.validation' });
	}
	if (table === 'party_employments') {
		await profile('party_people', 'personPartyId');
		await profile('party_organizations', 'organizationPartyId');
	} else if (table === 'party_links' && fields.kind === 'insurer') {
		await profile('party_organizations', 'linkedPartyId');
	}
}

/** Ensures at most one primary row exists in the target scope before persisting a primary. */
async function demoteConflictingPrimaries(tx: Tx, table: SyncedTableName, id: string, merged: Fields, now: Date) {
	if (merged.isPrimary !== true) return;
	const { channel, context, employmentId } = merged;
	if (table === 'party_contact_points' && isContactPointChannel(channel) && isContactPointContext(context)) {
		await tx
			.updateTable('party_contact_points')
			.set((eb) => ({ isPrimary: false, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', String(merged.partyId))
			.where('channel', '=', channel)
			.where('context', '=', context)
			.where(
				'employmentId',
				typeof employmentId === 'string' ? '=' : 'is',
				typeof employmentId === 'string' ? employmentId : null,
			)
			.where('isPrimary', '=', true)
			.where('id', '!=', id)
			.execute();
	} else if (table === 'party_addresses' && isAddressContext(context)) {
		await tx
			.updateTable('party_addresses')
			.set((eb) => ({ isPrimary: false, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', String(merged.partyId))
			.where('context', '=', context)
			.where(
				'employmentId',
				typeof employmentId === 'string' ? '=' : 'is',
				typeof employmentId === 'string' ? employmentId : null,
			)
			.where('isPrimary', '=', true)
			.where('id', '!=', id)
			.execute();
	} else if (table === 'party_employments') {
		await tx
			.updateTable('party_employments')
			.set((eb) => ({ isPrimary: false, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('personPartyId', '=', String(merged.personPartyId))
			.where('isPrimary', '=', true)
			.where('id', '!=', id)
			.execute();
	}
}

/** A party is listed, searched and addressed by the name of its profile: kept with every profile write. */
async function syncDisplayName(tx: Tx, table: SyncedTableName, merged: Fields, now: Date) {
	const text = (value: unknown) => (typeof value === 'string' ? value : '');
	const displayName =
		table === 'party_people'
			? computePartyDisplayName({
					kind: 'person',
					person: { firstName: text(merged.firstName), lastName: text(merged.lastName) },
				})
			: table === 'party_organizations'
				? computePartyDisplayName({ kind: 'organization', organization: { name: text(merged.name) } })
				: '';
	if (!displayName) return;
	await tx
		.updateTable('parties')
		.set((eb) => ({ displayName, revision: eb('revision', '+', 1), updatedAt: now }))
		.where('id', '=', String(merged.partyId))
		.where('displayName', '!=', displayName)
		.execute();
}

/** Keeps `client_facets.status` and `party_roles.status` (where `role = 'client'`) aligned across writes. */
async function syncClientStatus(tx: Tx, table: SyncedTableName, id: string, merged: Fields, now: Date) {
	const { status } = merged;
	const partyId = String(merged.partyId);
	if (table === 'client_facets' && isClientStatus(status)) {
		await tx
			.updateTable('party_roles')
			.set((eb) => ({ status, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', partyId)
			.where('role', '=', 'client')
			.where((eb) => eb('status', 'is distinct from', status))
			.execute();
	} else if (table === 'party_roles' && merged.role === 'client' && isClientStatus(status)) {
		await tx
			.updateTable('client_facets')
			.set((eb) => ({ status, revision: eb('revision', '+', 1), updatedAt: now }))
			.where('partyId', '=', partyId)
			.where('status', '!=', status)
			.execute();
	} else if (table === 'party_roles' && merged.role === 'client' && status === null) {
		// A role written without a status takes the one the client's record holds.
		const facet = await tx
			.selectFrom('client_facets')
			.select('status')
			.where('partyId', '=', partyId)
			.executeTakeFirst();
		if (facet)
			await tx
				.updateTable('party_roles')
				.set((eb) => ({ status: facet.status, revision: eb('revision', '+', 1), updatedAt: now }))
				.where('id', '=', id)
				.execute();
	}
}

/**
 * A party role is set (PUT) or removed (DELETE), never changed, and only by who holds the role's write right with
 * its module booked. Rows the caller may not see are not visible here either (RLS), so they cannot be removed.
 * Setting a role the party already has changes nothing, whichever device sent it first.
 */
async function partyRoleWrite(tx: Tx, op: SyncWriteRequest['ops'][number], check: RoleCheck) {
	const existing = await tx.selectFrom('party_roles').select(['role']).where('id', '=', op.id).executeTakeFirst();
	// A role is added or removed; only a client's status changes in place (no-op if already deleted).
	if (op.op === 'PATCH') {
		const onlyStatus = Object.keys(op.data ?? {}).every((key) => key === 'status');
		if (!onlyStatus || !canSetPartyRole('client', check)) throw forbidden();
		if (!existing) return 'skip';
		if (existing.role !== 'client') throw forbidden();
		if (op.data?.status !== null && !isClientStatus(op.data?.status))
			throw new ApiError(400, 'error.validation', { status: 'error.validation' });
		return 'apply';
	}
	const role = op.op === 'DELETE' ? existing?.role : op.data?.role;
	if (role === undefined && op.op === 'DELETE') return 'apply';
	if (!isPartyRole(role)) throw new ApiError(400, 'error.validation', { role: 'error.validation' });
	if (!canSetPartyRole(role, check)) throw forbidden();
	if (op.op === 'PUT' && existing && existing.role !== role) throw forbidden();
	if (op.op === 'PUT' && typeof op.data?.party_id === 'string') {
		const same = await tx
			.selectFrom('party_roles')
			.select('id')
			.where('partyId', '=', op.data.party_id)
			.where('role', '=', role)
			.executeTakeFirst();
		if (same && same.id !== op.id) return 'skip';
	}
	return 'apply';
}

/**
 * Label groups and options bound to a role are only managed by someone who sees that role. Checking this before
 * Postgres RLS avoids turning a forbidden write into a 500 error.
 */
async function labelCatalogWrite(
	tx: Tx,
	table: 'contact_label_groups' | 'contact_labels',
	op: SyncWriteRequest['ops'][number],
	check: RoleCheck,
) {
	if (table === 'contact_label_groups') {
		const existing = await tx
			.selectFrom('contact_label_groups')
			.select('role')
			.where('id', '=', op.id)
			.executeTakeFirst();
		if (existing?.role && !canSeePartyRole(existing.role, check)) throw forbidden();
		if (op.op !== 'DELETE' && op.data && 'role' in op.data && op.data.role !== null && op.data.role !== undefined) {
			if (!isPartyRole(op.data.role)) throw new ApiError(400, 'error.validation', { role: 'error.validation' });
			if (!canSeePartyRole(op.data.role, check)) throw forbidden();
		}
		return;
	}
	const existing = await tx
		.selectFrom('contact_labels')
		.select(['role', 'groupId'])
		.where('id', '=', op.id)
		.executeTakeFirst();
	if (existing?.role && !canSeePartyRole(existing.role, check)) throw forbidden();
	const groupId = typeof op.data?.group_id === 'string' ? op.data.group_id : existing?.groupId;
	if (op.op !== 'DELETE' && typeof groupId === 'string' && z.uuid().safeParse(groupId).success) {
		const group = await tx
			.selectFrom('contact_label_groups')
			.select('role')
			.where('id', '=', groupId)
			.executeTakeFirst();
		if (group?.role && !canSeePartyRole(group.role, check)) throw forbidden();
	}
}

/**
 * A link made for a role (the GP of a Spitex client) is changed only by who may set that role; one without a role
 * needs only the contacts' write right, checked with the table. A link that is not visible counts as missing.
 */
const workTimeTables: ReadonlySet<SyncedTableName> = new Set(['work_time_blocks', 'work_time_days', 'work_time_weeks']);

/**
 * Working time is personal. Blocks and days: only one's own, and not in a week that is handed in or approved.
 * Weeks: the owner hands one in (and may withdraw it while it waits); an approver approves or hands it back.
 * Returns 'decide' when the write approves a week, so the caller records who decided.
 */
async function workTimeWrite(
	tx: Tx,
	table: SyncedTableName,
	op: SyncWriteRequest['ops'][number],
	check: RoleCheck,
	userId: string,
): Promise<'decide' | undefined> {
	const row = await tx.selectFrom(table).selectAll().where('id', '=', op.id).executeTakeFirst();
	const stored = row ? dbToFields(table, row) : null;
	const fields = op.op === 'DELETE' ? {} : uploadToFields(table, op.data ?? {}).fields;
	const merged = { ...stored, ...fields };
	if (stored && fields.userId !== undefined && fields.userId !== stored.userId) throw forbidden();
	if (table === 'work_time_days') {
		if (
			(stored?.kind === 'vacation' || merged.kind === 'vacation') &&
			(!stored ||
				op.op === 'DELETE' ||
				merged.kind !== stored.kind ||
				merged.half !== stored.half ||
				merged.date !== stored.date)
		)
			throw forbidden();
		// One entry per day. Days recorded twice before this rule stay editable.
		if (
			op.op !== 'DELETE' &&
			typeof merged.date === 'string' &&
			merged.date !== stored?.date &&
			(await tx
				.selectFrom('work_time_days')
				.select('id')
				.where('userId', '=', userId)
				.where('date', '=', merged.date)
				.where('id', '!=', op.id)
				.executeTakeFirst())
		)
			throw new ApiError(409, 'error.ws.vacation.occupied');
	}
	if (table === 'work_time_weeks') {
		const approver = check.grants('time.approve');
		if (op.op === 'DELETE') {
			if (!stored || approver || (stored.userId === userId && stored.status === 'submitted')) return undefined;
			throw forbidden();
		}
		if (merged.status === 'approved') {
			if (!approver || !stored) throw forbidden();
			return 'decide';
		}
		// Handing in: one's own week, once. A handed-in week changes only by withdrawing or deciding it.
		if (merged.userId !== userId || stored) throw forbidden();
		return undefined;
	}
	for (const candidate of [stored, op.op === 'DELETE' ? null : merged]) {
		if (!candidate) continue;
		if (candidate.userId !== userId) throw forbidden();
		const closed = await tx
			.selectFrom('work_time_weeks')
			.select('id')
			.where('userId', '=', userId)
			.where('weekStart', '=', startOfWeek(String(candidate.date).slice(0, 10)))
			.executeTakeFirst();
		if (closed) throw new ApiError(409, 'error.ws.time.week_locked');
	}
	return undefined;
}

/** The row as stored and as it will be after the write, as synced fields. */
async function storedAndMerged(tx: Tx, table: SyncedTableName, op: SyncWriteRequest['ops'][number]) {
	const row = await tx.selectFrom(table).selectAll().where('id', '=', op.id).executeTakeFirst();
	const stored = row ? dbToFields(table, row) : null;
	const fields = op.op === 'DELETE' ? {} : uploadToFields(table, op.data ?? {}).fields;
	return { stored, merged: { ...stored, ...fields } };
}

async function partyLinkWrite(tx: Tx, op: SyncWriteRequest['ops'][number], check: RoleCheck) {
	const existing = await tx.selectFrom('party_links').select(['role']).where('id', '=', op.id).executeTakeFirst();
	if (existing?.role && (!isPartyRole(existing.role) || !canSetPartyRole(existing.role, check))) throw forbidden();
	if (op.op !== 'DELETE' && op.data && 'role' in op.data && op.data.role !== null && op.data.role !== undefined) {
		if (!isPartyRole(op.data.role)) throw new ApiError(400, 'error.validation', { role: 'error.validation' });
		if (!canSetPartyRole(op.data.role, check)) throw forbidden();
	}
}

/**
 * The plan follows the client's status (`client-status.ts`): a Spitex visit only for an inquiry or an active client,
 * a recurring need only for an active one. Checked on creation, client assignment, kind change, or period extension.
 */
async function checkPlannable(tx: Tx, table: SyncedTableName, op: SyncWriteRequest['ops'][number]) {
	if ((table !== 'appointments' && table !== 'spitex_visit_needs') || op.op === 'DELETE') return;
	let partyId: unknown;
	if (table === 'appointments') {
		const existing = await tx
			.selectFrom('appointments')
			.select(['kind', 'partyId'])
			.where('id', '=', op.id)
			.executeTakeFirst();
		const kind = op.data?.kind ?? existing?.kind;
		partyId = op.data && 'party_id' in op.data ? op.data.party_id : existing?.partyId;
		if (kind !== 'spitex' || typeof partyId !== 'string') return;
		if (existing?.kind === 'spitex' && existing.partyId === partyId) return;
	} else {
		const existing = await tx
			.selectFrom('spitex_visit_needs')
			.select(['partyId', 'startsOn', 'endsOn'])
			.where('id', '=', op.id)
			.executeTakeFirst();
		partyId = op.data && 'party_id' in op.data ? op.data.party_id : existing?.partyId;
		if (typeof partyId !== 'string') return;
		const periodChanged =
			!existing ||
			existing.partyId !== partyId ||
			(op.data?.ends_on !== undefined && op.data.ends_on !== existing.endsOn) ||
			(op.data?.starts_on !== undefined && op.data.starts_on !== existing.startsOn);
		if (!periodChanged) return;
	}
	const facet = await tx.selectFrom('client_facets').select('status').where('partyId', '=', partyId).executeTakeFirst();
	const roleEntry = facet
		? null
		: await tx
				.selectFrom('party_roles')
				.select('status')
				.where('partyId', '=', partyId)
				.where('role', '=', 'client')
				.executeTakeFirst();
	const status = facet?.status ?? roleEntry?.status;
	if (!status) return;
	if (table === 'appointments' && !canPlanVisit(status))
		throw new ApiError(400, 'error.ws.client_not_plannable', { partyId: 'error.ws.client_not_plannable' });
	if (table === 'spitex_visit_needs' && !canPlanNeed(status))
		throw new ApiError(400, 'error.ws.client_need_inactive', { partyId: 'error.ws.client_need_inactive' });
}

const labelErrors = {
	unknown: 'error.ws.label_unknown',
	archived: 'error.ws.label_archived',
	single: 'error.ws.label_single',
	role: 'error.ws.label_role',
} as const satisfies Record<LabelProblem, ProductTranslationKey>;

/**
 * A party's labels come from the catalog the caller sees (RLS): new ids must be options they see, not archived,
 * one per single-choice group and only for parties with the group's role. Ids the party had stay, also those of
 * groups the caller cannot see.
 */
async function checkLabels(tx: Tx, partyId: string, before: readonly LabelId[], next: readonly LabelId[]) {
	const ids = [...new Set(next)];
	if (ids.some((id) => !z.uuid().safeParse(id).success)) throw new ApiError(400, 'error.validation');
	const known = ids.length
		? await tx.selectFrom('contact_labels').select(['id', 'groupId', 'archived']).where('id', 'in', ids).execute()
		: [];
	const groupIds = [...new Set(known.map((option) => option.groupId))];
	const groups = groupIds.length
		? await tx
				.selectFrom('contact_label_groups')
				.select(['id', 'multiple', 'role', 'archived'])
				.where('id', 'in', groupIds)
				.execute()
		: [];
	const roles = await tx.selectFrom('party_roles').select('role').where('partyId', '=', partyId).execute();
	const problem = checkContactLabels({
		next: ids,
		before,
		known: known.map((option) => ({ ...option, id: option.id as LabelId, groupId: option.groupId as LabelGroupId })),
		groups: groups.map((group) => ({ ...group, id: group.id as LabelGroupId })),
		roles: roles.map((row) => row.role),
	});
	if (problem) throw new ApiError(400, 'error.validation', { labels: labelErrors[problem] });
}

/** Campaigns never target labels of health roles (`client` / `patient`). */
async function checkCampaignLabels(tx: Tx, before: readonly LabelId[], next: readonly LabelId[]) {
	const ids = [...new Set(next)];
	if (ids.some((id) => !z.uuid().safeParse(id).success)) throw new ApiError(400, 'error.validation');
	const options = await labelOptions(tx, ids);
	for (const id of ids) {
		const kept = before.includes(id);
		const option = options.get(id);
		if (!option) {
			if (kept) continue;
			throw new ApiError(400, 'error.validation', { audienceLabels: 'error.ws.label_unknown' });
		}
		if (!kept && (option.archived || option.group.archived))
			throw new ApiError(400, 'error.validation', { audienceLabels: 'error.ws.label_archived' });
		if (option.group.role && partyRoleAccess[option.group.role].health)
			throw new ApiError(400, 'error.validation', { audienceLabels: 'error.ws.label_role' });
	}
}

async function checkReferences(
	tx: Tx,
	scope: { tenantId: string; userId: string },
	table: SyncedTableName,
	fields: Fields,
) {
	const targets = { party: 'parties', invoice: 'invoices', task: 'tasks', expense: 'expenses' } as const;
	type Target = keyof typeof targets;
	type Reference = NonNullable<Column['references']> | 'tasks' | 'expenses';
	const references = new Map<Reference, Set<string>>();
	function add(target: Reference, value: unknown) {
		if (value == null) return;
		if (!z.uuid().safeParse(value).success) throw new ApiError(400, 'error.validation');
		const ids = references.get(target) ?? new Set<string>();
		ids.add(value as string);
		references.set(target, ids);
	}
	for (const column of syncedTables[table].columns as readonly Column[])
		if (column.references) add(column.references, fields[column.field]);
	for (const id of (fields.appointmentIds ?? []) as string[]) add('appointments', id);
	for (const id of (fields.assigneeIds ?? fields.mentions ?? []) as string[]) add('users', id);
	const links = (fields.targets ?? (fields.target ? [fields.target] : [])) as { kind: Target; id: string }[];
	for (const link of links) add(targets[link.kind], link.id);
	if (references.size === 0) return;
	// Personal reminders cannot be published as a shared comment or file target.
	const taskIds = references.get('tasks');
	if (taskIds) {
		const visible = await tx
			.selectFrom('tasks')
			.select('id')
			.where('id', 'in', [...taskIds])
			.where('reportVisitId', 'is', null)
			.execute();
		if (visible.length !== taskIds.size)
			throw new ApiError(400, 'error.validation', { reference: 'error.ws.not_found' });
	}
	await asTenantSystem(tx, scope, async () => {
		if (table === 'invoices' && fields.partyId) {
			const id = (fields.physioCase as Invoice['physioCase'])?.prescriptionId;
			if (
				id &&
				!(await tx
					.selectFrom('prescriptions')
					.select('id')
					.where('id', '=', id)
					.where('partyId', '=', String(fields.partyId))
					.executeTakeFirst())
			)
				throw new ApiError(400, 'error.ws.invoice.recipient_mismatch');
		}
		// The appointment FK alone cannot distinguish another client's visit or a Physio appointment.
		if (table === 'spitex_notes' && fields.appointmentId != null)
			await checkVisit(tx, fields, { planner: true, userId: scope.userId });
		for (const [target, ids] of references) {
			const rows =
				target === 'users'
					? await tx
							.selectFrom('memberships')
							.select('userId')
							.where('tenantId', '=', scope.tenantId)
							.where('status', '=', 'active')
							.where('userId', 'in', [...ids])
							.execute()
					: await tx
							.selectFrom(target)
							.select('id')
							.where('id', 'in', [...ids])
							.execute();
			if (rows.length !== ids.size) throw new ApiError(400, 'error.validation', { reference: 'error.ws.not_found' });
		}
	});
}

function validate(table: SyncedTableName, record: Fields, before?: Fields) {
	const issues = writeValidationIssues(workspaceSchemas[table], record, before);
	if (!issues.length) return;
	const fields: { [field: string]: ProductTranslationKey } = {};
	for (const issue of issues) {
		const field = issue.path.join('.') || 'record';
		fields[field] ??= (
			issue.message.startsWith('error.') ? issue.message : 'error.validation'
		) as ProductTranslationKey;
	}
	throw new ApiError(400, 'error.validation', fields);
}

/** Kysely's camel-case plugin names columns by their snake_case name, e.g. `starts_at` → `startsAt`. */
function dbKey(column: Column): string {
	return column.column.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function dbToFields(table: SyncedTableName, row: Fields): Fields {
	const fields: Fields = {};
	for (const column of syncedTables[table].columns) {
		const value = row[dbKey(column)];
		if (value !== undefined || ('nullable' in column && column.nullable))
			fields[column.field] = value instanceof Date ? value.toISOString() : (value ?? null);
	}
	return fields;
}

function fieldsToDb(table: SyncedTableName, fields: Fields): Fields {
	const values: Fields = {};
	for (const column of syncedTables[table].columns) {
		// Server-owned columns keep what the server set (or their default); an upload never writes them.
		if (!(column.field in fields) || ('serverSet' in column && column.serverSet)) continue;
		const value = fields[column.field];
		// pg would send a JS array as a Postgres array literal, not as JSON.
		values[dbKey(column)] =
			column.type === 'json' && value !== null && value !== undefined ? JSON.stringify(value) : value;
	}
	return values;
}
