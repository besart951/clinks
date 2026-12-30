import type { MergePartiesInput, MergePartiesResponse } from '@clinks/contracts/parties';
import { asTenantSystem, inScope } from '@clinks/db/scope';
import { planPartyMerge } from '@clinks/domain/party-merge';
import { ApiError, forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { finishEmployments, mergeContactEntries, mergeEmployments } from './merge-employments.ts';
import { mergeFacets } from './merge-facets.ts';
import { mergeIdentity, mergeRoles } from './merge-identity.ts';
import { reconcileLinks } from './merge-links.ts';
import { repointReferences } from './merge-references.ts';
import { readMergeSource } from './merge-source.ts';
import type { MergeWrite } from './merge-write.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;
/**
 * Atomic server-side operations on parties that cross RLS-gated roles/facets or need multi-table referential
 * updates (such as duplicate merging across modules).
 */
export class PartyService {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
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

		const actor = { tenantId, userId: claims.sub };
		await inScope(this.#services.db, actor, async (tx) => {
			const { keep, merge, links, groups } = await readMergeSource(tx, actor, input);
			const plan = planPartyMerge(keep, merge, links, { groupOf: (id) => groups.get(id) });
			if (!plan.ok) {
				if (plan.reason === 'different_employees') throw new ApiError(409, 'error.conflict');
				throw new ApiError(400, 'error.validation', { mergeId: 'error.validation' });
			}
			const now = this.#services.now();
			const change: MergeWrite = {
				tenantId,
				keepId: keep.party.id,
				mergeId: merge.party.id,
				keepBefore: keep,
				plan,
				now,
			};
			await mergeIdentity(tx, change);
			await mergeRoles(tx, change);
			const jobs = await mergeEmployments(tx, change);
			await mergeContactEntries(tx, change);
			await finishEmployments(tx, change, jobs);
			await mergeFacets(tx, change);
			await asTenantSystem(tx, actor, async () => {
				await reconcileLinks(tx, change, links, plan.links, now);
				await repointReferences(tx, change);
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
