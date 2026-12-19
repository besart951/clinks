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

test(
	'keeps the protected role and its actions separate beside the settings menu',
	{ tag: ['@settings', '@auth', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/roles');
		const role = page.locator('#role-form');
		const title = role.getByRole('heading', { level: 2, name: /Administrator/ });
		const duplicate = role.getByRole('button', { name: 'Duplizieren' });
		const help = title.getByRole('button');
		await expect(help).toBeVisible();
		for (const width of [1440, 1152, 1024, 768, 390, 320]) {
			await page.setViewportSize({ width, height: 900 });
			await expect
				.poll(async () => {
					const lock = await help.boundingBox();
					const action = await duplicate.boundingBox();
					return lock && action && (lock.x + lock.width <= action.x || lock.y + lock.height <= action.y);
				})
				.toBe(true);
		}
		await page.setViewportSize({ width: 1024, height: 900 });
		await duplicate.click();
		await expect(role.locator('#role-name')).toHaveValue(/Administrator/);
	},
);
