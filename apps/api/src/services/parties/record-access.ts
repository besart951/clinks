import type { FilesOpenedInput, FilesOpenedResponse, RecordFile } from '@clinks/contracts/record-access';
import { inScope } from '@clinks/db/scope';
import type { Permission } from '@clinks/domain/modules';
import { forbidden } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { requirePermission } from '../permissions.ts';

type Dependencies = Pick<Services, 'db' | 'now'>;

/** What a person needs to open the file at all; without it they cannot have opened it in the app. */
const readPermission = {
	patient: 'physio.read',
	client: 'spitex.read',
} as const satisfies Record<RecordFile, Permission>;

/** One entry per person and file within this time, however often they return to it. */
const repeatWindow = 30 * 60_000;
/** An opening that happened offline may arrive this much later and keeps its own time. */
const latest = 30 * 24 * 60 * 60_000;

/**
 * The access log of files with health data: who opened which patient's or client's file, and when. Writes are
 * audited where they happen; reads happen on the device, so it reports them here.
 */
export class RecordAccess {
	readonly #services: Dependencies;

	constructor(services: Dependencies) {
		this.#services = services;
	}

	async opened(claims: AccessClaims, input: FilesOpenedInput, caller: Caller): Promise<FilesOpenedResponse> {
		const tenantId = claims.tenant_id;
		if (!tenantId) throw forbidden();
		const now = this.#services.now();
		return inScope(this.#services.db, { tenantId, userId: claims.sub }, async (tx) => {
			for (const file of new Set(input.entries.map((entry) => entry.file)))
				await requirePermission(tx, tenantId, claims.sub, readPermission[file]);
			let recorded = 0;
			for (const entry of input.entries) {
				// A file removed since, or one of another tenant, is not visible here and leaves no entry.
				const party = await tx.selectFrom('parties').select('id').where('id', '=', entry.partyId).executeTakeFirst();
				if (!party) continue;
				const openedAt = new Date(
					Math.min(now.getTime(), Math.max(now.getTime() - latest, Date.parse(entry.openedAt))),
				);
				const repeated = await tx
					.selectFrom('audit')
					.select('id')
					.where('tenantId', '=', tenantId)
					.where('actorId', '=', claims.sub)
					.where('action', '=', 'party.opened')
					.where('target', '=', entry.partyId)
					.where('createdAt', '>', new Date(now.getTime() - repeatWindow))
					.executeTakeFirst();
				if (repeated) continue;
				await audit(
					tx,
					{
						tenantId,
						actorId: claims.sub,
						action: 'party.opened',
						target: entry.partyId,
						meta: { file: entry.file, openedAt: openedAt.toISOString() },
					},
					caller,
				);
				recorded++;
			}
			return { recorded };
		});
	}
}
