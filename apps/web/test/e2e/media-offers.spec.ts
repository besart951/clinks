import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');
test(
	'revises and pauses a CHF pass using the published exercise on desktop and phone',
	{ tag: '@media' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('link', { name: 'Videoredaktion' }).click();
		await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
		await page
			.getByRole('option', { name: /Beweglichkeit/ })
			.first()
			.click();
		await page.getByLabel('Titel', { exact: true }).fill('Testübung');
		await page.getByLabel('Für Pakete und Abos geeignet').check();
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(page.getByText('Fassung gespeichert')).toBeVisible();
		await page.getByRole('button', { name: 'Fassung veröffentlichen' }).click();
		await expect(page.getByRole('button', { name: 'Fachlich sperren' })).toBeVisible();
		await page.goto('/#/physio');
		await page.getByRole('link', { name: 'Videoangebote' }).click();
		await page.getByRole('button', { name: 'Angebot erstellen' }).click();
		await page.getByLabel('Angebotsname').fill('Trainingspass');
		await page.getByLabel('Preis (CHF)').fill('29.90');
		await page.getByLabel('Leistungen und Bedingungen').fill('Einmaliger Zugang während 10 Tagen');
		await page.getByLabel('Dauer in Tagen').fill('10');
		for (const width of [1440, 390, 320, 844]) {
			await page.setViewportSize({ width, height: width === 844 ? 390 : 800 });
			const form = page.locator('form');
			await expect(form).toBeVisible();
			expect(
				await form.evaluate(
					(e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth + 1,
				),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('offer-' + width + '.png') });
		}
		await page.getByRole('combobox', { name: 'Enthaltene Videos und Programme' }).click();
		await page.getByRole('option', { name: 'Testübung' }).click();
		await page.getByRole('button', { name: 'Angebotsversion speichern' }).click();
		await expect(page.getByText('Trainingspass')).toBeVisible();
		await page.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
		await page.getByLabel('Preis (CHF)').fill('32.90');
		await page.getByRole('button', { name: 'Angebotsversion speichern' }).click();
		await page.getByRole('button', { name: 'Verkauf pausieren' }).click();
		await expect(page.getByRole('button', { name: 'Verkauf fortsetzen' })).toBeVisible();
		await page.reload();
		await expect(page.getByRole('button', { name: 'Verkauf fortsetzen' })).toBeVisible();
	},
);
