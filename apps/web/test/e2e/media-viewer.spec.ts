import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the isolated demo profiles');
test(
	'opens the personal library by code on desktop and phone and signs out on a shared device',
	{ tag: '@media' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		await page.getByLabel('Öffentlicher Katalog').check();
		await page.getByLabel('Neue Verkäufe erlauben').check();
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(page.getByText('Einstellungen gespeichert')).toBeVisible();
		const tenant = await page.evaluate(() => JSON.parse(localStorage.getItem('clinks.workspace.session')!).tenantId);
		await page.goto('/#/media/viewer/' + tenant + '/physio');
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			await expect(page.getByRole('heading', { name: 'Meine Übungen' })).toBeVisible();
			await expect(page.getByLabel('E-Mail-Adresse')).toBeInViewport();
			expect(
				await page
					.locator('main')
					.evaluate((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('viewer-' + width + '.png') });
		}
		await page.getByLabel('E-Mail-Adresse').fill('demo-viewer@example.test');
		await page.getByRole('button', { name: 'Code anfordern' }).click();
		await page.getByLabel('Bestätigungscode').fill('000000');
		await page.getByRole('button', { name: 'Code bestätigen' }).click();
		await expect(page.getByText('Sie sind angemeldet.')).toBeVisible();
		await page.reload();
		await page.getByRole('button', { name: 'Persönlichen Zugang abmelden' }).click();
		await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
	},
);
