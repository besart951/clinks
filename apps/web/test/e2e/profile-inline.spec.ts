import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Edits only an isolated demo profile.');
for (const width of [390, 1440]) {
	test(
		'navigates profile fields and keeps invalid drafts at ' + width + 'px',
		{ tag: '@settings' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await signIn(page);
			await page.goto('/#/settings/profile');
			const first = page.locator('[data-inline-field="firstName"]');
			const last = page.locator('[data-inline-field="lastName"]');
			const name = first.locator('input');
			await first.locator('[data-inline-start]').first().click();
			await name.fill('Nora');
			await name.press('Tab');
			await expect(last.locator('input')).toBeFocused();
			await expect(first.getByText('Nora', { exact: true })).toBeVisible();
			await last.locator('input').press('Shift+Tab');
			await expect(name).toBeFocused();
			await name.fill('');
			await page.getByRole('heading', { level: 1 }).first().click();
			await expect(first.getByRole('alert')).toBeVisible();
			await expect(name).toHaveValue('');
			await name.fill('Entwurf');
			await name.press('Escape');
			await expect(first.getByText('Nora', { exact: true })).toBeVisible();
			await first.locator('[data-inline-start]').first().click();
			await name.fill('Lena');
			await name.press('Enter');
			await expect(first.getByText('Lena', { exact: true })).toBeVisible();
		},
	);
}
