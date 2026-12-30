import { expect, it, vi } from 'vitest';
import { checkoutOffer } from '../src/lib/data/media/shop.ts';
import { StoragePreferences } from '../src/lib/platform/web-storage.ts';

const ctx = { tenantId: 't1', scope: 'physio' as const };
function shop() {
	const items = new Map<string, string>();
	const cache = new StoragePreferences({
		getItem: (key) => items.get(key) ?? null,
		setItem: (key, value) => {
			items.set(key, value);
		},
		removeItem: (key) => {
			items.delete(key);
		},
	});
	const checkout = vi.fn(async (_versionId: string, requestId: string) => ({ url: 'https://example.ch/' + requestId }));
	return { cache, orders: { checkout } };
}

it('reuses the same checkout after a connection loss, for less than fifteen minutes from the original attempt', async () => {
	const { cache, orders } = shop();
	const submit = (time: number) => checkoutOffer(orders, cache, ctx, 'user', 'offer', time);
	orders.checkout.mockRejectedValueOnce(new Error('offline'));
	await expect(submit(0)).rejects.toThrow('offline');
	const id = orders.checkout.mock.calls[0][1];
	await submit(899_999);
	expect(orders.checkout).toHaveBeenLastCalledWith('offer', id);
	await submit(900_000);
	expect(orders.checkout.mock.lastCall![1]).not.toBe(id);
	const newer = orders.checkout.mock.lastCall![1];
	await submit(1000);
	expect(orders.checkout.mock.lastCall![1]).not.toBe(newer);
});

it('separates attempts for each viewer, tenant, area and offer', async () => {
	const { cache, orders } = shop();
	await checkoutOffer(orders, cache, ctx, 'user', 'offer', 0);
	await checkoutOffer(orders, cache, ctx, 'other', 'offer', 0);
	await checkoutOffer(orders, cache, { ...ctx, tenantId: 't2' }, 'user', 'offer', 0);
	await checkoutOffer(orders, cache, { ...ctx, scope: 'spitex' }, 'user', 'offer', 0);
	await checkoutOffer(orders, cache, ctx, 'user', 'another-offer', 0);
	expect(new Set(orders.checkout.mock.calls.map(([, id]) => id)).size).toBe(5);
});
