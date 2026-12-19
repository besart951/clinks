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
	const note = 'Abendrunde ' + 'Einsatzrapport'.repeat(5);
	await page.locator('#te-description').fill(note);
	await page.locator('form').getByRole('button', { name: 'Speichern' }).click();
	const region = page.getByRole('region', { name: 'Zeiterfassung', exact: true });
	const saved = region.getByRole('row').filter({ hasText: note });
	for (const width of [1024, 1440, 768, 390, 320]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(saved).toContainText('01:15');
		await expect(saved.getByText(note)).toBeVisible();
		await expect(saved.getByRole('button', { name: 'Löschen' })).toBeVisible();
		await expect.poll(() => region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
		await region.focus();
		await expect(region).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(saved.getByRole('button', { name: 'Löschen' })).toBeFocused();
	}
});
