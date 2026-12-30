import { availableAudience, campaignLabelProblem } from '@clinks/domain/audience-labels';
import { matchesLabels } from '@clinks/domain/contact-labels';
import type { LabelId } from '@clinks/domain/ids';
import { newsletterAddress } from '@clinks/domain/party-contactable';
import type { AudienceView } from '@clinks/contracts/newsletter';
import type { TableReader } from '../../data/database.ts';
import type { RequestContext } from '../../data/repository.ts';
import { visibleOptions, labelFailure } from '../parties/labels.ts';
import type { DemoRules } from '../rules.ts';

export function campaignRules(db: TableReader, context: RequestContext): DemoRules<'campaigns'> {
	return {
		label: (row) => row.name,
		check(before, after, fields) {
			if (!fields.includes('audienceLabels')) return;
			const problem = campaignLabelProblem(
				after.audienceLabels,
				visibleOptions(db, context, after.tenantId),
				before?.audienceLabels,
			);
			if (problem) throw labelFailure(context, 'audienceLabels', problem);
		},
	};
}

/** Selection and suppression use a single snapshot for review, audience count and dispatch. */
export function campaignAudience(
	db: TableReader,
	context: RequestContext,
	tenantId: string,
	labels: readonly LabelId[],
): AudienceView {
	const result = { count: 0, suppressed: 0 };
	const options = visibleOptions(db, context, tenantId);
	if (!availableAudience(labels, options)) return result;
	const groupOf = (id: LabelId) => options.get(id)?.group.id;
	const contactPoints = Map.groupBy(
		db.table('partyContactPoints').filter((row) => row.tenantId === tenantId),
		(row) => row.partyId,
	);
	const employments = Map.groupBy(
		db.table('partyEmployments').filter((row) => row.tenantId === tenantId),
		(row) => row.personPartyId,
	);
	const blocked = new Map(
		db
			.table('newsletterConsents')
			.filter((row) => row.tenantId === tenantId)
			.map((row) => [row.email, row.status === 'unsubscribed']),
	);
	for (const party of db.table('parties')) {
		if (party.tenantId !== tenantId || party.archived || !matchesLabels(party.labels, labels, groupOf)) continue;
		const email = newsletterAddress({
			party,
			contactPoints: contactPoints.get(party.id) ?? [],
			employments: employments.get(party.id) ?? [],
			addresses: [],
		});
		if (!email) continue;
		if (blocked.get(email)) result.suppressed++;
		else result.count++;
	}
	return result;
}
