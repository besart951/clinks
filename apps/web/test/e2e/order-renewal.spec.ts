import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses synthetic demo orders with deliberately different successors.');

async function openOrder(page: Page, name: string) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/clients');
	await expect(page.getByRole('button', { name: /^Ohne nächsten Einsatz/ })).toBeVisible();
	const first = await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const raw = localStorage.getItem(key)!;
		const db: Snapshot = JSON.parse(raw);
		const { id } = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!;
		const orders = db.careOrders.filter((o) => o.tenantId === id).slice(0, 3);
		db.careOrders = db.careOrders.filter((o) => o.tenantId !== id);
		for (const [index, o] of orders.entries()) {
			const [firstName, lastName] = ['Nora Beispiel', 'Mia Sommer', 'Dina Winter'][index].split(' ');
			const person = db.parties.find((p) => p.id === o.partyId)!;
			Object.assign(
				db.partyPeople.find((p) => p.partyId === o.partyId)!,
				{ firstName, lastName },
			);
			person.displayName = firstName + ' ' + lastName;
			db.partyRoles.find((r) => r.partyId === o.partyId && r.role === 'client')!.status = 'active';
			o.validFrom = '2026-09-01';
			o.validUntil = '2026-11-23';
			o.assessedOn = '2026-09-01';
			o.doctor = 'Dr. Andrea Keller';
			o.diagnoses = 'Angaben aus der letzten Abklärung';
			o.items = o.items.slice(0, 2);
			db.careOrders.push(o);
			// An older order spans both dates but is superseded on the 24th.
			if (index === 1)
				db.careOrders.push({
					...o,
					id: '019e0c44-1890-7262-825c-8e2c6bbdfabc' as typeof o.id,
					validFrom: '2026-07-01',
					validUntil: '2026-12-09',
				});
			if (index)
				db.careOrders.push({
					...o,
					id: crypto.randomUUID().replace(/^(.{14})./, '$17') as typeof o.id,
					validFrom: index === 1 ? '2026-11-24' : '2026-12-04',
					validUntil: '2027-01-20',
					doctor: 'Dr. Toni Meier',
				});
		}
		localStorage.setItem(key, JSON.stringify(db));
		return orders[0];
	});
	await page.reload();
	await page.getByRole('link', { name, exact: true }).click();
	await expect(page.locator('[data-section="client.order"]')).toContainText('Heute letzter gültiger Tag');
	return first;
}

for (const width of [390, 1440]) {
	test('creates a separate order from selected suggestions once at ' + width, { tag: '@spitex' }, async ({ page }) => {
		const first = await openOrder(page, 'Nora Beispiel');
		const orders = () =>
			page.evaluate((id) => {
				const data: Snapshot = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
				return data.careOrders.filter((o) => o.partyId === id);
			}, first.partyId);
		await page.setViewportSize({ width, height: 844 });
		const card = page.locator('[data-section="client.order"]');
		const renew = card.getByRole('button', { name: 'Folgeverordnung', exact: true });
		await renew.press('Enter');
		const dialog = page.getByRole('dialog', { name: 'Neue Folgeverordnung' });
		await expect(dialog.getByLabel('Ärztin oder Arzt')).toHaveValue(first.doctor);
		await expect(dialog.getByLabel('Diagnosen')).toHaveValue('');
		await expect(dialog.getByLabel('Bedarfsabklärung am')).toHaveValue('');
		const start = dialog.getByLabel('Gültig ab');
		const end = dialog.getByLabel('Gültig bis');
		await expect(start).toHaveValue('2026-11-24');
		await expect(end).toHaveValue('');
		await expect(dialog.getByLabel('Tätigkeit').first()).toHaveValue(first.items[0].activity);
		await expect(dialog.getByLabel('Minuten', { exact: true }).first()).toHaveValue(
			String(first.items[0].minutesPerMonth),
		);
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		expect(await orders()).toEqual([first]);
		await renew.dblclick();
		await expect(dialog).toHaveCount(1);
		const save = dialog.getByRole('button', { name: 'Folgeverordnung speichern' });
		await end.fill('2026-11-23');
		await save.click();
		await expect(dialog).toBeVisible();
		expect(await orders()).toEqual([first]);
		await end.fill('2027-01-30');
		await dialog.getByLabel('Minuten', { exact: true }).first().fill('180');
		await save.dblclick();
		await expect(dialog).toBeHidden();
		await expect(card).toContainText('Folgeverordnung vom 24.11.2026 bis 30.01.2027');
		await expect(renew).toHaveCount(0);
		const savedOrder = card.locator('details').filter({ hasText: 'Folgeverordnung vom' });
		await savedOrder.locator('summary').press('Enter');
		await expect(savedOrder).toContainText('180 min/Monat');
		await page.reload();
		await expect(card).toContainText('Heute letzter gültiger Tag');
		await expect(card).toContainText('30.01.2027');
		const list = await orders();
		expect(list).toHaveLength(2);
		expect(list).toContainEqual(first);
		const next = list.find((o) => o.id !== first.id)!;
		expect(next.id).toMatch(/^[a-f0-9-]{14}7/);
		expect(next).toMatchObject({
			assessedOn: null,
			doctor: first.doctor,
			diagnoses: '',
			validFrom: '2026-11-24',
			validUntil: '2027-01-30',
		});
		expect(next.items).toHaveLength(first.items.length);
		expect(next.items[0].minutesPerMonth).toBe(180);
		const saved = new Set(first.items.map((i) => i.id));
		for (const item of next.items) {
			expect(item.id).toMatch(/^[a-f0-9-]{14}7/);
			expect(saved.has(item.id)).toBe(false);
		}
	});
}
test(
	'shows a continuous successor and warns before filling a gap across another order',
	{ tag: '@spitex' },
	async ({ page }) => {
		await openOrder(page, 'Mia Sommer');
		const card = page.locator('[data-section="client.order"]');
		await expect(card).toContainText('Folgeverordnung vom 24.11.2026 bis 20.01.2027');
		const renew = card.getByRole('button', { name: 'Folgeverordnung', exact: true });
		await expect(renew).toHaveCount(0);
		await page.getByRole('main').getByRole('link', { name: 'Klient:innen', exact: true }).click();
		await page.getByRole('link', { name: 'Dina Winter', exact: true }).click();
		await renew.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Nächste Verordnung ab 04.12.2026');
		const until = dialog.getByLabel('Gültig bis');
		await until.fill('2026-12-04');
		const save = dialog.getByRole('button', { name: 'Folgeverordnung speichern' });
		await expect(save).toBeDisabled();
		await expect(dialog).toContainText('Bereits verordnet');
		await until.fill('2026-12-03');
		await dialog.getByLabel('Gültig ab').fill('2026-11-25');
		await expect(dialog).toContainText('ein Tag offen');
		await expect(save).toBeEnabled();
		await page.keyboard.press('Escape');
		await expect(renew).toBeVisible();
	},
);
