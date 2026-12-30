import { addDays, startOfWeek } from '@clinks/domain/dates';
import { type Snapshot } from '../data/database.ts';
import { seedSessions } from './seed/activity.ts';
import { seedCareRecord } from './seed/care-record.ts';
import { add, seedContext } from './seed/context.ts';
import { seedHomeCare } from './seed/home-care.ts';
import { ensureTagLabel, seedLabels } from './seed/labels.ts';
import { seedPhysioBilling } from './seed/physio.ts';
import { seedPractice } from './seed/practice.ts';
import { seedCareLinks, seedClientStatuses, seedInsurers } from './seed/relationships.ts';
import { seedCare } from './seed/spitex.ts';
import { templateRoles, user } from './seed/tenants.ts';
import { seedTargetTimes, seedWorkTime } from './seed/work-time.ts';

export { demoPassword, mulberry32 } from './seed/context.ts';
export { demoRowsFor } from './seed/starter.ts';

/** Builds the full demo data set for two tenants and one platform super administrator. */
export function createSeed(now: Date = new Date(), seed = 20261121): Snapshot {
	const context = seedContext(now, seed);
	user(context, { first: 'Plattform', last: 'Admin', email: 'admin@clinks.ch', superAdmin: true });
	const besi = user(context, { first: 'Besi', last: 'Morina', email: 'besi@stille.ch' });

	const { physioStaff, physio, physioId } = seedPractice(context, besi);
	const { spitexStaff, spitex, spitexId, spitexWorkers, clients } = seedHomeCare(context, besi);
	// Added last so the rows above keep their random values. Besi and Fatma plan; the others only see their own
	// visits, and only of released weeks: the past two and the current one. Next week is still a draft.
	const visiting = templateRoles(context, spitex.tenant)['spitex.care'];
	templateRoles(context, physio.tenant);
	const visitors = new Set(spitexStaff.slice(2).map((member) => member.user.id));
	for (const membership of context.snapshot.memberships)
		if (membership.tenantId === spitexId && visitors.has(membership.userId)) membership.roleId = visiting;
	for (const offset of [-14, -7, 0]) {
		const release = add(context, 'weekReleases', {
			tenantId: spitexId,
			weekStart: startOfWeek(addDays(context.today, offset)),
			releasedBy: besi.id,
		});
		// Released after the plan was made, so no seeded visit counts as changed since.
		release.createdAt = release.updatedAt = now.toISOString();
	}
	// Last as well, so the plans above keep their random values.
	seedWorkTime(
		context,
		physioId,
		physioStaff.map((member) => member.user),
	);
	seedWorkTime(context, spitexId, [besi, ...spitexWorkers]);
	seedCare(context, spitexId, clients, besi.id);
	seedPhysioBilling(context, physioId);
	seedCareRecord(context, spitexId, clients, besi.id);

	seedSessions(context, besi, spitexStaff);
	seedLabels(context);
	seedClientStatuses(context);
	seedInsurers(context);
	seedCareLinks(context);
	// Campaigns go to who carries «Newsletter».
	for (const campaign of context.snapshot.campaigns)
		campaign.audienceLabels = [ensureTagLabel(context, campaign.tenantId, 'Newsletter')];
	seedTargetTimes(context);
	return context.snapshot;
}
