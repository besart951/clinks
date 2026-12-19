import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the seeded Spitex workspace.');
test(
	'shows the next visit before the address and expands labels without opening the dossier',
	{ tag: '@spitex' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
		await page.goto('/#/spitex/clients');
		await expect(page.getByRole('columnheader').nth(1)).toHaveText('Nächster Einsatz');
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			const details = page.locator('main details').filter({ hasText: 'Merkmale' }).first();
			await details.locator('summary').click();
			await expect(details).toHaveJSProperty('open', true);
			await expect(page).toHaveURL(/spitex\/clients/);
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			await details.locator('summary').press('Enter');
			await expect(details).toHaveJSProperty('open', false);
			if (width === 390) await page.getByRole('button', { name: 'Karten', exact: true }).click();
		}
	},
);

test(
	'filters active clients without a next visit and removes a client once an open visit is planned',
	{ tag: ['@spitex', '@calendar'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
		// Towards the end of the seeded schedule some active clients have only past visits.
		await page.clock.setFixedTime(new Date('2026-12-11T16:00:00Z'));
		await page.goto('/#/spitex/clients');
		const toggle = page.getByRole('button', { name: /^Ohne nächsten Einsatz/ });
		await toggle.press('Space');
		const rows = page.locator('tbody tr');
		await expect(rows.first()).toBeVisible();
		const count = await rows.count();
		await expect(toggle).toHaveAccessibleName('Ohne nächsten Einsatz ' + count);
		await expect(rows.locator('time')).toHaveCount(0);
		const first = rows.first().getByRole('link').first();
		const name = (await first.innerText()).trim();
		const search = page.getByRole('main').getByRole('searchbox');
		await search.fill(name);
		await expect(toggle).toHaveAccessibleName('Ohne nächsten Einsatz 1');
		await page.setViewportSize({ width: 390, height: 844 });
		await page.getByRole('button', { name: 'Karten', exact: true }).click();
		await expect(toggle).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: 'Filter, 1 aktiv' }).click();
		await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
		await page.getByRole('button', { name: 'Fertig', exact: true }).click();
		await expect(toggle).toHaveAttribute('aria-pressed', 'false');
		await toggle.click();
		await page.getByRole('main').getByRole('link', { name }).click();
		const planning = page.getByRole('region', { name: 'Einsatzplanung', exact: true });
		await planning.getByRole('button', { name: 'Einsatz planen' }).click();
		await planning.getByLabel('Tätigkeit').fill('Kontrollbesuch');
		await planning.locator('input[type=date]').fill('2026-12-14');
		await planning.getByRole('button', { name: 'Offenen Einsatz anlegen' }).click();
		await expect(planning.getByRole('button', { name: 'Einsatz planen' })).toBeVisible();
		await page.goto('/#/spitex/clients');
		await expect(toggle).toHaveAccessibleName('Ohne nächsten Einsatz ' + (count - 1));
		await toggle.click();
		await search.fill(name);
		await expect(page.getByText(/Keine aktiven Klient:innen/)).toBeVisible();
		await expect(toggle).toHaveAccessibleName('Ohne nächsten Einsatz 0');
	},
);
