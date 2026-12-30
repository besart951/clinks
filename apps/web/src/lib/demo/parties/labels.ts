import { checkContactLabels, indexLabels, labelErrors, type LabelProblem } from '@clinks/domain/contact-labels';
import type { Party } from '@clinks/domain/party';
import { ApiError } from '../../data/api-error.ts';
import type { TableEditor, TableReader } from '../../data/database.ts';
import { partyAccess } from '../../data/collections/party-access.ts';
import type { RequestContext } from '../../data/repository.ts';
import { mockError } from '../repository.ts';
import type { DemoRuleMap } from '../rules.ts';

/** A catalog is scoped to the owner and to roles visible in this session. */
export function visibleOptions(db: TableReader, context: Pick<RequestContext, 'can' | 'booked'>, tenantId: string) {
	const { seesRole } = partyAccess(context);
	return indexLabels(
		db.table('labels').filter((row) => row.tenantId === tenantId && seesRole(row)),
		db.table('labelGroups').filter((row) => row.tenantId === tenantId && seesRole(row)),
	);
}
export function labelFailure(
	context: Pick<RequestContext, 'localize'>,
	field: 'labels' | 'audienceLabels',
	problem: LabelProblem,
) {
	return new ApiError(
		'validation',
		context.localize('error.validation'),
		{ [field]: context.localize(labelErrors[problem]) },
		'error.validation',
	);
}

export function checkPartyLabels(db: TableReader, context: RequestContext, before: Party | null, after: Party) {
	if (!after.labels.length) return;
	const options = visibleOptions(db, context, after.tenantId);
	const roles = db
		.table('partyRoles')
		.filter((entry) => entry.tenantId === after.tenantId && entry.partyId === after.id)
		.map((entry) => entry.role);
	const problem = checkContactLabels({ before: before?.labels ?? [], next: after.labels, options, roles });
	if (problem) throw labelFailure(context, 'labels', problem);
}

export function labelCatalogRules(db: TableEditor, context: RequestContext) {
	const { seesRole } = partyAccess(context);
	const invalid = () => mockError(context, 'validation', 'error.validation');
	return {
		contact_label_groups: {
			allows: seesRole,
			touches: [],
			removeTouches: ['labels'],
			after(before, after) {
				if (!before || after) return;
				db.replace(
					'labels',
					db.table('labels').filter((label) => label.tenantId !== before.tenantId || label.groupId !== before.id),
				);
			},
			check(before, after) {
				if (before && after.role !== before.role) throw invalid();
			},
		},
		contact_labels: {
			allows: seesRole,
			check(before, after) {
				if (before && before.groupId !== after.groupId) throw invalid();
				const group = db.table('labelGroups').find((g) => g.tenantId === after.tenantId && g.id === after.groupId);
				if (!group) throw invalid();
				if (!seesRole(group)) throw mockError(context, 'forbidden', 'error.forbidden');
				after.role = group.role;
			},
		},
	} satisfies DemoRuleMap;
}
