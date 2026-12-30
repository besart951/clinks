import { type PartyId, type TenantId } from '@clinks/domain/ids';
import { computePartyDisplayName } from '@clinks/domain/party';
import type { TableEditor } from '../../data/database.ts';
import { type RequestContext } from '../../data/repository.ts';
import type { DemoRuleMap } from '../rules.ts';
import { type DemoContractArchive } from './archive.ts';
import { partyRemoval } from './removal.ts';
import { entryRules } from './entries.ts';
import { roleRules } from './roles.ts';
import { checkPartyLabels, labelCatalogRules } from './labels.ts';
export function partyRules(
	db: TableEditor,
	context: RequestContext,
	archive: Pick<DemoContractArchive, 'scopesForParty'> | null,
) {
	const rename = (
		{ partyId, tenantId, updatedAt }: { partyId: PartyId; tenantId: TenantId; updatedAt: string },
		displayName: string,
	) => {
		const party = db.table('parties').find((row) => row.id === partyId && row.tenantId === tenantId);
		if (!party || !displayName || party.displayName === displayName) return;
		party.displayName = displayName;
		party.updatedAt = updatedAt;
		party.revision++;
	};

	return {
		...entryRules(db),
		...roleRules(db, context),
		...labelCatalogRules(db, context),
		parties: {
			label: (row) => row.displayName,
			touches: [],

			...partyRemoval(db, context, archive),
			check(before, after, fields) {
				if (fields.includes('labels')) checkPartyLabels(db, context, before, after);
			},
		},
		party_people: {
			touches: ['parties'],
			after: (_before, after) => {
				if (after) rename(after, computePartyDisplayName({ kind: 'person', person: after }));
			},
		},
		party_organizations: {
			touches: ['parties'],
			after: (_before, after) => {
				if (after) rename(after, computePartyDisplayName({ kind: 'organization', organization: after }));
			},
		},
	} satisfies DemoRuleMap;
}
