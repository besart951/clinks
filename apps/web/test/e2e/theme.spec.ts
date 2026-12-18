import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses demo sign-in.');

test('keeps the compact dark palette separate from light mode', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	const palette = () =>
		page.evaluate(() => {
			const style = getComputedStyle(document.body);
			return ['background', 'card', 'border', 'accent', 'muted-foreground'].map((key) =>
				style.getPropertyValue('--' + key).trim(),
			);
		});
	const light = await palette();
	await page.getByText('Dunkel', { exact: true }).first().click();
	await expect.poll(palette).toEqual(['#000', '#141414', '#333', '#262626', '#b5b5b5']);
	await page.getByText('Hell', { exact: true }).first().click();
	await expect.poll(palette).toEqual(light);
});
