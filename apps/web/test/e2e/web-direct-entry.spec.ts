import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'opens a populated task by direct URL after a reload at desktop and phone widths',
	{ tag: ['@calendar', '@planner'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=board&types=tasks');
		const task = page.locator('[data-card]').filter({ hasText: 'Hygienekonzept überarbeiten' }).first();
		await expect(task).toBeVisible();
		const id = await task.getAttribute('data-card');
		expect(id).toBeTruthy();
		await page.goto('/#/planner/' + id);
		const title = page.getByRole('heading', { name: 'Hygienekonzept überarbeiten', exact: true });
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
		]) {
			await page.setViewportSize({ width, height });
			await expect(title).toBeVisible();
			await page.reload();
			await expect(title).toBeVisible();
			await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue(
				'Hygienekonzept überarbeiten',
			);
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		}
	},
);
