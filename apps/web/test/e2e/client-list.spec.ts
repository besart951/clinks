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
