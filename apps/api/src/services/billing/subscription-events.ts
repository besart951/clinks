import { inScope, type Tx } from '@clinks/db/scope';
import { coreModules } from '@clinks/domain/modules';
import { planFor } from '@clinks/domain/plans';
import { ApiError } from '../../errors.ts';
import type { Services } from '../context.ts';
import type { SubscriptionState, SubscriptionUpdates } from '../ports/billing.ts';
import { audit } from '../audit.ts';
import { addRoleTemplates } from '../tenancy/role-templates.ts';

type Dependencies = Pick<Services, 'db' | 'now'> & { billing?: SubscriptionUpdates };

async function applyPlan(tx: Tx, tenantId: string, current: SubscriptionState['current'], now: Date) {
	const code = current?.plan ?? 'starter';
	const updated = await tx
		.updateTable('tenants')
		.set((tx) => ({
			plan: code,
			billingCycle: current?.cycle ?? 'monthly',
			trialEndsAt: null,
			enabledModules: current ? [...planFor(code).modules] : [...coreModules],
			updatedAt: now,
			revision: tx('revision', '+', 1),
		}))
		.where('id', '=', tenantId)
		.where('billingExempt', '=', false)
		.$if(!current, (q) => q.where((eb) => eb.or([eb('trialEndsAt', 'is', null), eb('trialEndsAt', '<=', now)])))
		.executeTakeFirst();
	if (updated.numUpdatedRows) await addRoleTemplates(tx, tenantId);
}

export async function reconcileSubscription({ db, now, billing }: Dependencies, raw: string, signature: string) {
	if (!billing) throw new ApiError(503, 'error.billing.unavailable');
	const event = await billing.event(raw, signature);
	if (!event) return;
	const { tenantId } = event;
	await inScope(db, { tenantId, userId: null }, async (tx) => {
		const account = await tx
			.selectFrom('billingAccounts')
			.selectAll()
			.where('tenantId', '=', tenantId)
			.where('customerId', '=', event.customer)
			.forUpdate()
			.executeTakeFirst();
		if (!account) return;
		const fresh = await tx
			.insertInto('billingEvents')
			.values({ id: event.id, tenantId })
			.onConflict((c) => c.doNothing())
			.returning('id')
			.executeTakeFirst();
		if (!fresh) return;
		// Reading the current subscription under the tenant lock also handles unordered webhook delivery.
		const { current, inGrace, status } = await billing.read(event.customer);
		await tx.updateTable('billingAccounts').set({ status }).where('tenantId', '=', tenantId).execute();
		// Keep entitlements during payment retries and preserve an unexpired trial after cancellation.
		if (!inGrace) await applyPlan(tx, tenantId, current, now());
		await audit(
			tx,
			{ tenantId, actorId: null, action: 'billing.subscription', target: tenantId, meta: { status } },
			null,
		);
	});
}
