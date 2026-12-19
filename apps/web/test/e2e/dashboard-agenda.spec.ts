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

test(
	'aligns the twelve-hour start times in the dashboard agenda',
	{ tag: ['@shell', '@spitex', '@calendar', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).first().click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		const main = page.getByRole('main');
		const agenda = main
			.locator('ol')
			.filter({ has: page.getByRole('link', { name: /Kompressionsstrümpfe anziehen/ }) });
		const times = agenda.locator('a time[datetime]');
		for (const width of [320, 390, 768, 1440]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(main.getByRole('button', { name: 'New appointment', exact: true })).toBeVisible();
			await expect(times.filter({ hasText: /[AP]M/ }).nth(1)).toBeVisible();
			await expect
				.poll(() =>
					times.evaluateAll((items) => {
						const lefts = items.map((item) => item.parentElement!.getBoundingClientRect().right);
						return (
							Math.max(...lefts) - Math.min(...lefts) <= 1 &&
							items.every(
								(item) =>
									item.clientHeight <= parseFloat(getComputedStyle(item).lineHeight) + 1 &&
									item.scrollWidth <= item.clientWidth + 1,
							)
						);
					}),
				)
				.toBe(true);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		}
		await page.setViewportSize({ width: 320, height: 844 });
		await main.getByRole('button', { name: 'New appointment', exact: true }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
	},
);
