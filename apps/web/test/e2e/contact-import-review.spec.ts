import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'previews CSV issues and imports only validated contacts on a small phone',
	{ tag: '@contacts' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 844 });
		await page.goto('/#/contacts');
		await page.getByRole('button', { name: 'Importieren', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: 'Kontakte importieren' });
		const text = dialog.getByLabel('CSV-Inhalt');
		const header = 'Vorname;Nachname;E-Mail;Ort';
		await text.fill(header);
		await expect(dialog.getByText(/unter der Kopfzeile/)).toBeVisible();
		const csv = [
			header,
			'Lea;Importtest;lea.importtest@example.ch;Bern',
			'Alex;;alex@example.ch;Biel',
			'Sam;UngültigeZeile;sam@;Bern',
		].join('\n');
		await dialog
			.locator('input[type=file]')
			.setInputFiles({ name: 'kontakte.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
		await expect(dialog.getByText('Nachname oder Firma fehlt.')).toBeVisible();
		await expect(dialog.getByText('Bitte gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
		await expect(dialog.getByText('1 von 3 Zeilen können importiert werden.')).toBeVisible();
		await expect(dialog.getByRole('listitem').first()).toContainText('Eintrag 2');
		const preview = dialog.getByRole('list', { name: /1 von 3 Zeilen/ });
		await preview.focus();
		await expect(preview).toBeFocused();
		await preview.press('Tab');
		await expect(preview).not.toBeFocused();
		expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
		await dialog.getByRole('button', { name: '1 importieren', exact: true }).click();
		await expect(dialog).toBeHidden();
		const search = page.getByLabel('Name, E-Mail, Telefon, Ort …');
		await search.fill('Importtest');
		await expect(page.getByRole('link', { name: 'Lea Importtest' })).toBeVisible();
		await search.fill('UngültigeZeile');
		await expect(page.getByRole('link', { name: /UngültigeZeile/ })).toHaveCount(0);
	},
);
