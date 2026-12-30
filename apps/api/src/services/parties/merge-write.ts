import type { PartyId } from '@clinks/domain/ids';
import { type PartyMergePlan } from '@clinks/domain/party-merge';
import type { PartyAggregate } from '@clinks/domain/party-contactable';

/** Prepared after locking both parties, applied on the same transaction as the audit entry. */
export interface MergeWrite {
	readonly tenantId: string;
	readonly keepId: PartyId;
	readonly mergeId: PartyId;
	readonly keepBefore: PartyAggregate;
	readonly plan: Extract<PartyMergePlan, { ok: true }>;
	readonly now: Date;
}
