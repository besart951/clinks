import { expect, it, vi } from 'vitest';
import { reconcileSubscription } from '../../src/services/billing/subscription-events.ts';
import type { SubscriptionState, SubscriptionUpdates } from '../../src/services/ports/billing.ts';
import { startApi } from './harness.ts';

it('reads a subscription once for its bound tenant, even when the same update arrives concurrently', async () => {
	const api = await startApi();
	try {
		const { tenantId } = await api.administrator('events@example.ch', 'Events');
		const other = await api.administrator('billing-other@example.ch', 'Other');
		const customer = 'test-account';
		await api.owner.insertInto('billingAccounts').values({ tenantId, customerId: customer }).execute();
		const read = vi
			.fn<SubscriptionUpdates['read']>()
			.mockResolvedValue({ status: 'active', inGrace: false, current: { plan: 'team', cycle: 'yearly' } });
		const accept = (tenant: string, id: string) => {
			const billing: SubscriptionUpdates = { event: async () => ({ id, tenantId: tenant, customer }), read };
			return reconcileSubscription(
				{ db: api.db, billing, now: () => new Date('2027-03-01T12:00:00Z') },
				'event',
				'test-signature',
			);
		};
		const plan = () =>
			api.owner
				.selectFrom('tenants')
				.select(['plan', 'billingCycle', 'enabledModules', 'trialEndsAt', 'revision'])
				.where('id', '=', tenantId)
				.executeTakeFirstOrThrow();
		await accept(other.tenantId, 'notice');
		expect(read).not.toHaveBeenCalled();
		await Promise.all([accept(tenantId, 'notice'), accept(tenantId, 'notice')]);
		expect(read).toHaveBeenCalledExactlyOnceWith(customer);
		const paid = await plan();
		expect(paid).toMatchObject({ plan: 'team', billingCycle: 'yearly', trialEndsAt: null });
		const grace: SubscriptionState = { status: 'past_due', inGrace: true, current: null };
		read.mockResolvedValueOnce(grace);
		await accept(tenantId, 'overdue');
		expect(await plan()).toEqual(paid);
	} finally {
		await api.stop();
	}
});
