import { mergePartyTargets } from '@clinks/domain/documents';
import { newId, type PartyId, type PartyRoleId } from '@clinks/domain/ids';
import type { PartyMergePlan } from '@clinks/domain/party-merge';
import { reboundEmploymentEntries } from '@clinks/domain/party-merge';
import { type PartyRoleEntry } from '@clinks/domain/party-roles';
import type { TableEditor } from '../../data/database.ts';
import { stamp, type Tables } from '../../data/database.ts';

type Plan = Extract<PartyMergePlan, { ok: true }>;
interface Change {
	keepId: PartyId;
	mergeId: PartyId;
	bump: <T extends { revision: number; updatedAt: string }>(row: T) => T;
}

function replaceIdentity(db: TableEditor, { keepId, mergeId, bump }: Change, plan: Plan) {
	const { tenantId } = plan.party;
	db.replace(
		'parties',
		db
			.table('parties')
			.filter((row) => row.id !== mergeId)
			.map((row) => (row.id === keepId ? bump({ ...plan.party }) : row)),
	);
	if (plan.identity.kind === 'person') {
		const person = plan.identity.person;
		db.replace(
			'partyPeople',
			db
				.table('partyPeople')
				.filter((row) => row.partyId !== mergeId)
				.map((row) => (row.partyId === keepId ? bump(person) : row)),
		);
	} else {
		const org = plan.identity.organization;
		db.replace(
			'partyOrganizations',
			db
				.table('partyOrganizations')
				.filter((row) => row.partyId !== mergeId)
				.map((row) => (row.partyId === keepId ? bump(org) : row)),
		);
	}

	const keepRoles = db.table('partyRoles').filter((row) => row.partyId === keepId);
	const keptRoleKinds = new Set(keepRoles.map((row) => row.role));
	const newRoles = plan.roles
		.filter((entry) => !keptRoleKinds.has(entry.role))
		.map((entry) =>
			stamp<PartyRoleEntry>({
				id: newId<PartyRoleId>(),
				tenantId,
				partyId: keepId,
				role: entry.role,
				status: entry.status,
			}),
		);
	db.replace('partyRoles', [...db.table('partyRoles').filter((row) => row.partyId !== mergeId), ...newRoles]);
}

function replaceEmploymentEntries(db: TableEditor, { keepId, mergeId, bump }: Change, plan: Plan) {
	db.replace('partyEmployments', [
		...db
			.table('partyEmployments')
			.filter(
				(row) =>
					row.personPartyId !== keepId &&
					row.personPartyId !== mergeId &&
					row.organizationPartyId !== keepId &&
					row.organizationPartyId !== mergeId,
			),
		...plan.employments.map((emp) => bump(emp)),
	]);
	const reboundOthers = <R extends Tables['partyContactPoints'] | Tables['partyAddresses']>(
		rows: readonly R[],
	): R[] => {
		const others = rows.filter((row) => row.partyId !== keepId && row.partyId !== mergeId);
		const updates = reboundEmploymentEntries(others, plan.employmentReplacements);
		return others.map((row) => {
			const update = updates.get(row.id);
			return update ? bump({ ...row, ...update }) : row;
		});
	};
	db.replace('partyContactPoints', [
		...reboundOthers(db.table('partyContactPoints')),
		...plan.contactPoints.map((point) => bump(point)),
	]);
	db.replace('partyAddresses', [
		...reboundOthers(db.table('partyAddresses')),
		...plan.addresses.map((address) => bump(address)),
	]);
}
function replaceFacetsAndLinks(db: TableEditor, { keepId, mergeId, bump }: Change, plan: Plan) {
	const replaceFacet = <
		K extends 'clientFacets' | 'patientFacets' | 'employeeFacets' | 'financeFacets' | 'referrerFacets',
	>(
		table: K,
		facet: Tables[K] | undefined,
	) => {
		const rest = db.table(table).filter((row) => row.partyId !== keepId && row.partyId !== mergeId);
		db.replace(table, (facet ? [...rest, bump({ ...facet, partyId: keepId })] : rest) as Tables[K][]);
	};
	replaceFacet('clientFacets', plan.facets.client);
	replaceFacet('patientFacets', plan.facets.patient);
	replaceFacet('employeeFacets', plan.facets.employee);
	replaceFacet('financeFacets', plan.facets.finance);
	replaceFacet('referrerFacets', plan.facets.referrer);

	const untouchedLinks = db
		.table('partyLinks')
		.filter(
			(row) =>
				row.partyId !== keepId &&
				row.partyId !== mergeId &&
				row.linkedPartyId !== keepId &&
				row.linkedPartyId !== mergeId,
		);
	db.replace('partyLinks', [...untouchedLinks, ...plan.links.map((link) => bump(link))]);
}
export const partyReferences = [
	'appointments',
	'invoices',
	'tasks',
	'mails',
	'prescriptions',
	'notes',
	'visitNeeds',
] as const;

function moveReferences(db: TableEditor, { keepId, mergeId, bump }: Change) {
	const repoint = <K extends (typeof partyReferences)[number]>(table: K) => {
		db.replace(
			table,
			db.table(table).map((row) => (row.partyId === mergeId ? bump({ ...row, partyId: keepId }) : row)) as Tables[K][],
		);
	};

	for (const table of partyReferences) repoint(table);
	db.replace(
		'newsletterConsents',
		db.table('newsletterConsents').map((row) => (row.partyId === mergeId ? { ...row, partyId: keepId } : row)),
	);
	db.replace(
		'comments',
		db
			.table('comments')
			.map((row) =>
				row.target.kind === 'party' && row.target.id === mergeId
					? bump({ ...row, target: { kind: 'party', id: keepId } })
					: row,
			),
	);
	db.replace(
		'documents',
		db.table('documents').map((doc) => {
			if (!doc.targets.some((t) => t.kind === 'party' && t.id === mergeId)) return doc;

			return bump({ ...doc, targets: mergePartyTargets(doc.targets, keepId, mergeId) });
		}),
	);
}
export function applyPartyMerge(db: TableEditor, plan: Plan, mergeId: PartyId, now: string) {
	const change: Change = {
		keepId: plan.party.id,
		mergeId,
		bump: (row) => ({ ...row, revision: row.revision + 1, updatedAt: now }),
	};
	replaceIdentity(db, change, plan);
	replaceEmploymentEntries(db, change, plan);
	replaceFacetsAndLinks(db, change, plan);
	moveReferences(db, change);
}
