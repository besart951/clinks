import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the seeded Spitex schedule.');
test('opens complete details of overlapping visits on a phone', { tag: ['@calendar', '@spitex'] }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/#/calendar?view=calendar&unit=week');
	const group = page.locator('[data-week-group]').first();
	await group.click();
	const list = page.getByRole('dialog', { name: /\d+ Termine/ });
	await expect(list).toBeVisible();
	const entries = list.getByRole('button', { name: /\d\d:\d\d–\d\d:\d\d/ });
	await expect(entries.nth(1)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(group).toBeFocused();
	await group.click();
	await entries.first().click();
	await expect(list).toBeHidden();
	await expect(page.getByRole('dialog')).toBeVisible();
});
