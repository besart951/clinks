import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the demo team.');
test(
	'shows full team appointment titles and expands the weekly load',
	{ tag: ['@team', '@spitex', '@calendar'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		await page.getByRole('grid').first().locator('..').getByRole('link', { name: 'Fatma Yilmaz' }).first().click();
		const card = page.locator('[data-section="person.appointments"]');
		const row = card.locator('li a').first();
		await expect(row).toBeVisible();
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect
				.poll(() => row.evaluate((el) => Array.from(el.children).every((c) => c.scrollWidth <= c.clientWidth + 1)))
				.toBe(true);
			if (width < 640)
				await expect
					.poll(() =>
						row.evaluate(
							(el) => el.children[1]!.getBoundingClientRect().top >= el.children[0]!.getBoundingClientRect().bottom,
						),
					)
					.toBe(true);
		}
		await card.locator('summary').click();
		await expect(card.locator('details li')).toHaveCount(7);
		await expect(card.locator('details li').first()).toBeVisible();
	},
);
