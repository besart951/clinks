import { test, expect } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the demo admin.');
test(
	'shows the selected role before mobile filters and retains the active search',
	{ tag: ['@settings', '@auth'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signIn(page);
		await page.goto('/#/settings/roles');
		const role = page.locator('#role-form');
		const toggle = role.locator('[aria-controls="rights-filters"]');
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		const search = role.getByLabel('Rechte durchsuchen');
		await expect(search).toBeHidden();
		await toggle.click();
		await search.fill('Kontakte');
		await toggle.click();
		await expect(toggle).toContainText('1 aktiv');
		await expect(role.getByText('Kontakte', { exact: true }).first()).toBeVisible();
		await page.setViewportSize({ width: 1440, height: 900 });
		await expect(search).toHaveValue('Kontakte');
	},
);
