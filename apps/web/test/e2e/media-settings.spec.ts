import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');
test(
	'edits the Physio library on a phone and retains separate Spitex settings',
	{ tag: ['@media', '@settings'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings');
		await page.getByRole('link', { name: 'Videothek', exact: true }).click();
		// Every value saves on its own: the name on Enter, each switch as it changes.
		await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toHaveCount(0);
		const name = page.getByLabel('Name der Bibliothek');
		await name.fill('Bewegung zu Hause');
		await name.press('Enter');
		await expect(page.getByText('Name der Bibliothek gespeichert')).toBeVisible();
		await page.getByRole('switch', { name: 'Öffentlicher Katalog' }).check();
		await page.getByRole('switch', { name: 'Persönliche Zuweisungen' }).check();
		await expect(page.getByText('Persönliche Zuweisungen gespeichert')).toBeVisible();
		// The duration limits belong together: one button for the three.
		await page.getByLabel('Standard', { exact: true }).fill('45');
		await page.getByRole('button', { name: 'Dauer speichern' }).click();
		await expect(page.getByText('Freigabedauer in Tagen gespeichert')).toBeVisible();
		await page.getByRole('button', { name: 'Kategorie hinzufügen' }).click();
		await page.getByLabel('Kategoriename').fill('Ausführliche Anleitung für Übungen mit zusätzlichen Hilfsmitteln');
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			await expect(page.getByLabel('Kategoriename')).toBeVisible();
			expect(
				await page
					.getByLabel('Kategoriename')
					.locator('xpath=ancestor::form[1]')
					.evaluate((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('media-settings-' + width + '.png') });
		}
		await page.getByRole('button', { name: 'Kategorie speichern' }).click();
		await expect(page.getByText(/^Ausführliche Anleitung .+ gespeichert$/)).toBeVisible();
		await page.reload();
		await expect(name).toHaveValue('Bewegung zu Hause');
		await expect(page.getByLabel('Standard', { exact: true })).toHaveValue('45');
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/settings/media');
		await expect(name).toHaveValue('');
		await expect(page.getByRole('switch', { name: 'Öffentlicher Katalog' })).not.toBeChecked();
		await page.getByRole('switch', { name: 'Interne Bibliothek' }).check();
		await expect(page.getByText('Interne Bibliothek gespeichert')).toBeVisible();
	},
);
