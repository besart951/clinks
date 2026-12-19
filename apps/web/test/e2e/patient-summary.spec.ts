import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses demo patients.');
test('opens the missing prescription from the compact file', { tag: '@physio' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/physio');
	await page.getByRole('link', { name: 'Luca Baumann', exact: true }).first().click();
	await page.setViewportSize({ width: 390, height: 844 });
	const summary = page.getByRole('region', { name: 'Auf einen Blick' });
	await expect(page.locator('[data-section="patient.insurance"]')).toHaveAttribute('data-detail-card', '');
	await summary.getByRole('button', { name: /Neue Verordnung/ }).click();
	await expect(page.getByRole('dialog').getByLabel('Ausgestellt am')).toBeVisible();
});
