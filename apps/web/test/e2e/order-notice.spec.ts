import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database.ts';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises an isolated synthetic planning inbox.');
const tag = ['@spitex', '@shell'];
const message = 'Eine Verordnung läuft aus. Folgeverordnung prüfen.';

async function prepare(page: Page, mode: 'active' | 'covered' | 'reader' = 'active') {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland', { exact: true }).first()).toBeVisible();
	await page.goto('/#/notifications');
	await expect(page.getByRole('heading', { name: 'Benachrichtigungen' })).toBeVisible();
	const result = await page.evaluate((mode) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const tenantId = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!.id;
		const userId = db.users.find((u) => u.email === 'besi@stille.ch')!.id;
		const order = db.careOrders.find((o) => o.tenantId === tenantId)!;
		const partyId = order.partyId;
		db.partyRoles.find((r) => r.role === 'client' && r.partyId === partyId)!.status = 'active';
		db.careOrders = db.careOrders.filter((o) => o.partyId !== partyId);
		order.validFrom = '2026-09-01';
		order.validUntil = '2026-12-10';
		order.diagnoses = 'Vertrauliche Testangabe';
		db.careOrders.push(order);
		if (mode === 'covered')
			db.careOrders.push({
				...order,
				id: '019e0c44-1890-7262-825c-8e2c6bbdfabc' as typeof order.id,
				validFrom: '2026-12-11',
				validUntil: '2027-01-28',
			});
		if (mode === 'reader') {
			const membership = db.memberships.find((m) => m.userId === userId && m.tenantId === tenantId)!;
			const role = db.roles.find((r) => r.tenantId === tenantId && r.id !== membership.roleId)!;
			Object.assign(role, { kind: 'custom', permissions: ['contacts.read', 'spitex.read'] });
			membership.roleId = role.id;
		}
		const id = '019e0c44-1890-7262-825c-8e2c6bbdf111' as Snapshot['notifications'][number]['id'];
		const stamp = '2026-11-23T09:00:00.000Z';
		db.notifications.push({
			id,
			tenantId,
			userId,
			kind: 'plan',
			message: { key: 'ui.ws.notification.order_expiring', params: {} },
			href: '/notifications?order=' + order.id,
			read: false,
			revision: 1,
			createdAt: stamp,
			updatedAt: stamp,
		});
		localStorage.setItem(key, JSON.stringify(db));
		localStorage.setItem('clinks.workspace.sections', JSON.stringify({ 'client.order': false }));
		return { id, partyId, name: db.parties.find((p) => p.id === partyId)!.displayName };
	}, mode);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Benachrichtigungen' })).toBeVisible();
	return result;
}
async function isRead(page: Page, id: string) {
	return page.evaluate((id) => {
		const db: Snapshot = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
		return db.notifications.find((n) => n.id === id)!.read;
	}, id);
}
for (const width of [390, 1440])
	test('opens an expiring order from a neutral notification at ' + width, { tag }, async ({ page }) => {
		const { partyId, id, name } = await prepare(page);
		await page.setViewportSize({ width, height: 844 });
		let entry = page.getByRole('main').getByRole('button', { name: new RegExp(message) });
		if (width === 1440) {
			await page.goto('/#/dashboard');
			await page.getByRole('button', { name: /Benachrichtigungen,/ }).press('Enter');
			entry = page.getByRole('button', { name: new RegExp(message) });
		}
		await expect(entry).toBeVisible();
		await expect(entry).not.toContainText(name);
		await expect(entry).not.toContainText('Vertrauliche Testangabe');
		await entry.press('Enter');
		await expect(page).toHaveURL(new RegExp('/spitex/clients/' + partyId + '[?]section=order'));
		const card = page.locator('[data-section="client.order"]');
		await expect(card.locator('[data-section-heading] button[aria-expanded]')).toBeFocused();
		await expect(card.getByRole('button', { name: 'Folgeverordnung', exact: true })).toBeVisible();
		await expect.poll(() => isRead(page, id)).toBe(true);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	});
test('a subsequent order retires a previously received link without opening the client', { tag }, async ({ page }) => {
	const { id } = await prepare(page, 'covered');
	await page.getByText(message, { exact: true }).click();
	await expect(page.getByText('Der Eintrag wurde nicht gefunden.').first()).toBeVisible();
	await expect(page).toHaveURL(/#\/notifications$/);
	expect(await isRead(page, id)).toBe(false);
});
test('a read-only role cannot see a previously cached reminder', { tag }, async ({ page }) => {
	const { id } = await prepare(page, 'reader');
	await expect(page.getByRole('main').getByRole('list').first()).toBeVisible();
	await expect(page.getByText(message, { exact: true })).toHaveCount(0);
	await page.getByRole('button', { name: /Benachrichtigungen,/ }).click();
	await expect(page.getByText(message, { exact: true })).toHaveCount(0);
	expect(await isRead(page, id)).toBe(false);
});
