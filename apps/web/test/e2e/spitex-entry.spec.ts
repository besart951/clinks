import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the seeded Spitex workspace.');
test('records time above a long mobile list and keeps drafts across resizing', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	await page.goto('/#/spitex/time');
	await expect(page.locator('tbody tr').first()).toBeVisible();
	const minutes = page.locator('#te-minutes');
	await expect(minutes).toBeInViewport();
	await minutes.fill('75');
	const toggle = page.getByRole('button', { name: 'Zeit erfassen', exact: true });
	for (const width of [320, 390, 768]) {
		await page.setViewportSize({ width, height: 844 });
		await expect(toggle).toBeInViewport();
		await toggle.click();
		await expect(minutes).toBeInViewport();
		await expect(minutes).toHaveValue('75');
		await toggle.click();
		await expect(minutes).toBeHidden();
	}
	await toggle.click();
	await page.locator('#te-description').fill('Abendrunde');
	await page.locator('form').getByRole('button', { name: 'Speichern' }).click();
	await page.setViewportSize({ width: 1024, height: 900 });
	await expect(page.getByRole('row').filter({ hasText: 'Abendrunde' })).toContainText('01:15');
});
