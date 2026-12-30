import { sameAddressPrimaryScope } from '@clinks/domain/party-addresses';
import { sameContactPointPrimaryScope } from '@clinks/domain/party-contact-points';
import type { TableEditor } from '../../data/database.ts';
import type { DemoRuleMap } from '../rules.ts';
import { detachJobEntries } from './removal.ts';

type Primary = { id: string; isPrimary: boolean; revision: number; updatedAt: string };
function setPrimary<Row extends Primary>(rows: Row[], after: Row | null, same: (a: Row, b: Row) => boolean) {
	if (!after?.isPrimary) return;
	for (const entry of rows) {
		if (entry.isPrimary && entry.id !== after.id && same(entry, after)) {
			entry.isPrimary = false;
			entry.revision++;
			entry.updatedAt = after.updatedAt;
		}
	}
}

export function entryRules(db: TableEditor) {
	return {
		party_employments: {
			touches: [],
			removeTouches: ['partyContactPoints', 'partyAddresses'],
			after: (before, after) => {
				if (before && !after) detachJobEntries(db, before.tenantId, new Map([[before.id, null]]));

				setPrimary(
					db.table('partyEmployments'),
					after,
					(a, b) => a.tenantId === b.tenantId && a.personPartyId === b.personPartyId,
				);
			},
		},
		party_contact_points: {
			touches: [],
			after: (_, next) => setPrimary(db.table('partyContactPoints'), next, sameContactPointPrimaryScope),
		},
		party_addresses: {
			touches: [],
			after: (_, next) => setPrimary(db.table('partyAddresses'), next, sameAddressPrimaryScope),
		},
	} satisfies DemoRuleMap;
}
