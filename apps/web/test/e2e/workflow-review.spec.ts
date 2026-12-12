import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

for (const width of [390, 1440]) {
	test('returns from a reset to the same address at ' + width + 'px', { tag: '@auth' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/#/login');
		const address = 'besi@stille.ch';
		const email = page.getByLabel('E-Mail-Adresse');
		await email.fill(address);
		await page.getByRole('link', { name: 'Passwort vergessen?' }).click();
		await expect(page).toHaveURL(/#\/forgot-password$/);
		await expect(email).toHaveValue(address);
		await page.getByRole('button', { name: 'Code senden' }).click();
		await page.getByLabel('Code', { exact: true }).fill('000000');
		await page.getByLabel('Neues Passwort', { exact: true }).fill('DemoNeustart9!');
		await page.getByRole('button', { name: 'Passwort setzen' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Dein Passwort wurde geändert' })).toBeVisible();
		await expect(page.getByText('Zurück zur Anmeldung')).toHaveCount(0);
		await page.getByRole('link', { name: 'Anmelden' }).click();
		await expect(email).toHaveValue(address);
		await page.getByLabel('Passwort', { exact: true }).fill('DemoNeustart9!');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page).toHaveURL(/#\/dashboard/);
	});

	test(
		'creates the first workspace with an optional module and team at ' + width + 'px',
		{ tag: ['@auth', '@settings'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await page.goto('/#/signup');
			await page.getByLabel('Vorname').fill('Mia');
			await page.getByLabel('Nachname').fill('Berg');
			await page.getByLabel('E-Mail-Adresse').fill('mia.berg@example.test');
			await page.getByLabel('Passwort', { exact: true }).fill('Beispiel2026!');
			await page.getByRole('checkbox').check();
			await page.getByRole('button', { name: 'Konto erstellen' }).click();
			await page.getByLabel('Code', { exact: true }).fill('000000');
			await page.getByRole('button', { name: 'Bestätigen' }).click();
			await page.getByLabel('Mandantenname').fill('Praxis Bergblick');
			const next = page.getByRole('button', { name: 'Weiter', exact: true });
			await next.click();
			await next.click();
			await page.getByRole('button', { name: 'Spitex', exact: true }).click();
			await next.click();
			await expect(page.getByRole('button', { name: 'Später einladen' })).toBeVisible();
			await page.getByLabel('E-Mail-Adressen').fill('tamara@example.test, lena@example.test');
			await next.click();
			await page.getByRole('button', { name: 'Arbeitsbereich erstellen' }).click();
			await expect(page).toHaveURL(/#\/dashboard/, { timeout: 12000 });
			await page.goto('/#/settings/team');
			await expect(page.getByText('tamara@example.test', { exact: true })).toBeVisible();
			await expect(page.getByText('lena@example.test', { exact: true })).toBeVisible();
		},
	);
}
test('a draft role does not appear to edit the administrator on a phone', { tag: '@settings' }, async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page);
	await page.goto('/#/settings/roles');
	const name = page.getByLabel('Name der Rolle');
	await expect(page.getByRole('button', { name: 'Duplizieren' })).toBeVisible();
	await page.getByRole('button', { name: 'Neue Rolle' }).click();
	await expect(name).toHaveValue('');
	await expect(page.getByText('Administrator', { exact: true })).not.toBeVisible();
	const save = page.getByRole('button', { name: 'Speichern', exact: true });
	await expect(save).toBeDisabled();
	await name.fill('Terminassistenz');
	await save.click();
	await expect(page.getByRole('tab', { name: /Mitglieder/ })).toBeVisible();
	await expect(name).toHaveValue('Terminassistenz');
});
