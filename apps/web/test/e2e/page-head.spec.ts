import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses demo sign-in.');
test(
	'keeps patient headings readable and returns focus after closing the form',
	{ tag: ['@physio', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		const title = page.getByRole('heading', { name: 'Patient:innen', exact: true, level: 1 });
		const add = page.getByRole('button', { name: 'Neue:r Patient:in', exact: true });
		for (const width of [320, 390, 768, 1024, 1440]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(title).toBeVisible();
			await expect.poll(() => title.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
			await expect(add).toBeInViewport();
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await add.click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toBeHidden();
		await expect(add).toBeFocused();
	},
);
