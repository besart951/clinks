import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the demo ledger on an isolated device.');

async function loadMonth(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	await expect(page.getByText('Noch offen', { exact: true })).toBeVisible();
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t: { name: string }) => t.name === 'Stille Spitex Seeland');
		const orders = db.careOrders.filter((o: { tenantId: string }) => o.tenantId === id).slice(0, 3);
		const services = db.visitServices;
		db.visitServices = services.filter((s: { tenantId: string }) => s.tenantId !== id);
		for (const [i, order] of orders.entries()) {
			db.parties.find((p: { id: string }) => p.id === order.partyId).displayName = [
				'Anna Bühler',
				'Bruno Keller',
				'Clara Frei',
			][i];
			order.validFrom = i === 2 ? '2026-12-01' : '2026-11-01';
			order.validUntil = '2026-12-31';
			order.items = [{ id: 'b', category: 'b', activity: 'Behandlung', minutesPerMonth: 120 }];
			if (i === 1) order.items.push({ id: 'a', category: 'a', activity: 'Beratung', minutesPerMonth: 120 });
			const service = services.find((s: { partyId: string }) => s.partyId === order.partyId);
			const visit = db.appointments.find((a: { id: string }) => a.id === service.appointmentId);
			visit.start = '2026-11-16T09:00:00Z';
			visit.end = '2026-11-16T11:30:00Z';
			db.visitServices.push({
				...service,
				category: 'b',
				activity: 'Behandlung',
				minutes: [90, 135, 30][i],
				outsideOrder: i === 2,
			});
		}
		const closed = db.careMonths.find((m: { tenantId: string }) => m.tenantId === id);
		closed.month = '2026-11-01';
		closed.partyId = orders[1].partyId;
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
}

for (const width of [1440, 390]) {
	test(
		'separates the category overrun from the available monthly minutes at ' + width,
		{ tag: '@spitex' },
		async ({ page }) => {
			await loadMonth(page);
			const button = (client: string) => page.getByRole('button', { name: new RegExp('KLV-Minuten für ' + client) });
			const details = page.locator('dl[aria-label^="KLV-Minuten für"]:visible');
			await page.setViewportSize({ width, height: 900 });
			await expect(button('Anna')).toContainText('30 Min. übrig');
			const over = button('Bruno');
			// The same column for the disclosure, even when the closed month has no checkbox.
			const chevronX = (name: string) =>
				button(name)
					.locator('svg')
					.evaluate((icon) => icon.getBoundingClientRect().left);
			await expect.poll(async () => Math.abs((await chevronX('Anna')) - (await chevronX('Bruno')))).toBeLessThan(1);

			await expect(over).toContainText('105 Min. übrig');
			await expect(over).toContainText('B · 15 Min. über Soll');
			await over.press('Enter');
			await expect(over).toHaveAttribute('aria-expanded', 'true');
			await expect(details).toContainText('135 von 120 Min.');
			await expect(details).toContainText('15 Min. über Soll');
			await expect(details).toContainText('Kein Soll');
			await page.getByRole('button', { name: 'Aktionen für Bruno Keller' }).click();
			await page.getByRole('menuitem', { name: 'Wiedereröffnen' }).click();
			await expect(page.getByRole('checkbox', { name: 'Bruno Keller auswählen' })).toBeVisible();
			await expect(details).toContainText('15 Min. über Soll');
			await button('Clara').click();
			await expect(details).toContainText('30 Min. erfasst');
			await expect(details).not.toContainText('Kein Soll');
			await expect(page.getByText('Ohne Verordnung', { exact: true }).filter({ visible: true })).toHaveCount(1);
			await expect(details).not.toContainText('übrig');
			await page.getByRole('button', { name: 'Nächster Monat' }).click();
			await expect(button('Anna')).toHaveCount(0);
			await page.getByRole('button', { name: 'Vorheriger Monat' }).click();
			await expect(over).toHaveAttribute('aria-expanded', 'false');
			await expect(over).toContainText('105 Min. übrig');
		},
	);
}
