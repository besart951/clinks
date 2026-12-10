import { test, expect } from '@playwright/test';
import { addContactField, signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the in-browser demo account.');

for (const width of [1440, 390, 320]) {
	test(
		`reveals optional contact fields and preserves the draft at ${width}px`,
		{ tag: '@contacts' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/contacts?new=1&email=anna%40example.ch');
			const sheet = page.getByRole('dialog', { name: 'Neuer Kontakt' });
			const email = sheet.getByLabel('E-Mail', { exact: true });
			await expect(email).toHaveValue('anna@example.ch');
			await email.fill('');
			await expect(email).toBeVisible();
			await expect(sheet.getByLabel('Strasse')).toHaveCount(0);
			await expect(sheet.getByLabel('Telefon')).toHaveCount(0);
			await sheet.getByLabel('Nachname').fill('Muster');
			await addContactField(page, 'Adresse');
			await expect(sheet.getByLabel('Strasse')).toBeFocused();
			await sheet.getByLabel('PLZ').fill('xx');
			await sheet.getByRole('button', { name: 'Speichern' }).click();
			await expect(sheet.getByLabel('PLZ')).toBeFocused();
			await expect(sheet.getByLabel('PLZ')).toHaveAttribute('aria-invalid', 'true');
			const city = await sheet.getByLabel('Ort', { exact: true }).boundingBox();
			expect(city).not.toBeNull();
			expect(city!.x + city!.width).toBeLessThanOrEqual(width);
			await sheet.getByLabel('PLZ').fill('3000');
			await sheet.getByLabel('Ort', { exact: true }).fill('Bern');
			await sheet.getByRole('button', { name: 'Speichern' }).click();
			await expect(sheet).toBeHidden();
			await page.goto('/#/contacts?new=1');
			await expect(sheet.getByLabel('Nachname')).toHaveValue('');
			await expect(sheet.getByLabel('Strasse')).toHaveCount(0);
			await expect(email).toHaveCount(0);
		},
	);
}
