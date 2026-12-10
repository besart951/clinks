import { expect, test } from '@playwright/test';

for (const path of ['/forgot-password', '/reset-password']) {
	test('opens the password form from an email using ' + path, { tag: '@auth' }, async ({ page }) => {
		await page.goto('/#' + path + '?token=example%2Btoken');
		await expect(page.locator('input[autocomplete="new-password"]')).toBeVisible();
	});
}

test('names an unavailable unsubscribe link without an empty tenant name', { tag: '@mail' }, async ({ page }) => {
	await page.goto('/#/unsubscribe/expired-example');
	await expect(page.getByRole('alert')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Vom Newsletter abmelden', exact: true })).toBeVisible();
});
