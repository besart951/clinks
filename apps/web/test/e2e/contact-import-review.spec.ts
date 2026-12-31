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
		const rows = Array.from({ length: 16 }, (_, i) => 'Lea;Prüfung' + i + ';;Bern');
		await text.fill([header, ...rows].join('\n'));
		await text.press('Tab');
		const longPreview = dialog.getByRole('list', { name: /16 von 16 Zeilen/ });
		await expect(longPreview).toBeFocused();
		await expect(longPreview.getByRole('listitem')).toHaveCount(16);
		await longPreview.press('End');
		await expect
			.poll(() =>
				longPreview.evaluate(
					(el) => el.scrollHeight > el.clientHeight && el.scrollHeight - el.clientHeight - el.scrollTop < 2,
				),
			)
			.toBe(true);
		await longPreview.press('Tab');
		await expect(longPreview).not.toBeFocused();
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

test('imports a referrer for reuse in patient registration', { tag: ['@contacts', '@physio'] }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/contacts');
	await page.getByRole('button', { name: 'Importieren', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Kontakte importieren' });
	await dialog.getByRole('switch', { name: 'Als Zuweiser importieren' }).click();
	const csv = dialog.getByLabel('CSV-Inhalt');
	await csv.fill('Vorname;Nachname;ZSR;Ort\nAlex;Importzuweiser;ungültig;Bern');
	await expect(dialog.getByText(/ZSR-Nummer mit einem Grossbuchstaben/)).toBeVisible();
	await csv.fill('Vorname;Nachname;ZSR;Ort\nAlex;Importzuweiser;N 7372.01;Bern');
	await dialog.getByRole('button', { name: '1 importieren', exact: true }).click();
	await expect(dialog).toBeHidden();
	await page.goto('/#/physio');
	await page.getByRole('button', { name: 'Neue:r Patient:in' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue:r Patient:in' });
	await sheet.getByLabel('Name, Ort, GLN oder ZSR suchen').fill('N737201');
	await expect(sheet.getByRole('button', { name: /Alex Importzuweiser/ })).toBeVisible();
});
