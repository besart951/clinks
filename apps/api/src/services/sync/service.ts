import { inScope } from '@clinks/db/scope';
import type { SyncWriteRequest } from '@clinks/contracts/sync';
import type { AccessClaims } from '../../tokens.ts';
import { forbidden } from '../../errors.ts';
import type { Caller, Services } from '../context.ts';
import { openBatch, finishBatch, type CreatePlan, type UploadMode } from './batch.ts';
import { rejectWrite } from './errors.ts';
import type { operationWriter } from './operation.ts';

type Dependencies = Pick<Services, 'db' | 'limiter'>;
type WriteOperation = ReturnType<typeof operationWriter>;
/**
 * Applies the PowerSync upload queue. Each request is one local transaction of a client; it is checked
 * (table, columns, permission, domain rules) and written in one database transaction with its audit
 * entries. Changes come back to every device through the sync streams.
 *
 * Conflicts: each write locks the row and replaces the fields it carries (last write wins per
 * field) and raises the revision.
 */
export class SyncService {
	readonly #services: Dependencies;
	readonly #createPlan: CreatePlan;
	readonly #apply: WriteOperation;

	constructor(services: Dependencies, createPlan: CreatePlan, apply: WriteOperation) {
		this.#services = services;
		this.#createPlan = createPlan;
		this.#apply = apply;
	}

	async write(
		claims: AccessClaims,
		request: SyncWriteRequest,
		caller: Caller,
		mode: UploadMode = 'upload',
	): Promise<{ applied: number }> {
		const tenantId = claims.tenant_id;
		if (!tenantId) throw forbidden();

		const actor = { tenantId, userId: claims.sub };
		await inScope(this.#services.db, actor, async (tx) => {
			const batch = await openBatch(tx, actor, caller, mode, request, this.#services.limiter, this.#createPlan);
			for (const op of request.ops) await this.#apply(tx, batch, op);
			await finishBatch(tx, batch);
		}).catch(rejectWrite);
		return { applied: request.ops.length };
	}
}
