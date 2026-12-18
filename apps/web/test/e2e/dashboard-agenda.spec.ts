import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'keeps visit details readable and the dismissed setup hidden in the Spitex dashboard',
	{ tag: ['@shell', '@spitex'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).first().click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		const main = page.getByRole('main');
		const setup = main.getByRole('heading', { name: 'Einrichtung abschliessen' });
		await expect(setup).toBeVisible();
		const visit = main.getByRole('link', { name: /Kompressionsstrümpfe anziehen/ }).first();
		await expect(visit).toBeVisible();
		for (const width of [320, 390, 768, 1440]) {
			await page.setViewportSize({ width, height: 844 });
			const text = visit.getByText(/Kompressionsstrümpfe anziehen/).last();
			await expect(text).toBeVisible();
			expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await main.getByRole('button', { name: 'Ausblenden', exact: true }).first().click();
		await expect(setup).toBeHidden();
		await page.reload();
		await expect(visit).toBeVisible();
		await expect(setup).toBeHidden();
		await visit.click();
		await expect(page).toHaveURL(/#\/calendar/);
	},
);
