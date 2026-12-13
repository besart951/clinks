import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(
	!!process.env.VITE_API_URL,
	'Uses demo accounts, invitation codes and starter data. The API sends a reset link.',
);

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

test(
	'opens the next appointment directly from a contact on a phone',
	{ tag: ['@calendar', '@contacts'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signIn(page);
		await page.goto('/#/contacts');
		await page.getByRole('button', { name: 'Neuer Kontakt' }).click();
		await page.getByLabel('Vorname').fill('Mira');
		await page.getByLabel('Nachname').fill('Felsen');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { name: 'Mira Felsen' })).toBeVisible();
		await page.getByRole('button', { name: 'Neuer Termin' }).first().click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Titel', { exact: true }).fill('Verlaufskontrolle');
		await dialog.getByLabel('Datum', { exact: true }).fill('2026-11-26');
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await page.getByRole('link', { name: /Nächster Termin/ }).click();
		await expect(page).toHaveURL(/calendar.*appointment=/);
		await expect(dialog.getByLabel('Titel', { exact: true })).toHaveValue('Verlaufskontrolle');
		await expect(dialog.getByLabel('Datum', { exact: true })).toHaveValue('2026-11-26');
	},
);
for (const width of [390, 1440]) {
	test('returns to invoice filters from the last result at ' + width + 'px', { tag: '@finance' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await signIn(page);
		await page.goto('/#/finance');
		const search = page.getByPlaceholder('Nummer oder Kontakt');
		await search.fill('2026');
		const back = page.getByRole('button', { name: 'Zur Suche und zu den Filtern' });
		await back.scrollIntoViewIfNeeded();
		await expect(back).toBeInViewport();
		await expect(search).not.toBeInViewport();
		await back.press('Enter');
		await expect(search).toBeFocused();
		await expect(search).toBeInViewport();
		await expect(search).toHaveValue('2026');
		await search.fill('2026-0001');
		await expect(back).toHaveCount(0);
		await expect(page.getByText('Ursula Baumann').filter({ visible: true })).toBeVisible();
	});
	test('shows names inside short calendar blocks at ' + width + 'px', { tag: '@calendar' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await signIn(page);
		await page.goto('/#/calendar');
		const block = page.getByRole('button', { name: /07:30.*Leon Brunner/ }).first();
		const name = block.getByText('Leon Brunner', { exact: true });
		await expect(name).toBeVisible();
		const fits = await name.evaluate((node) => {
			const rect = node.getBoundingClientRect();
			const button = node.closest('button')!.getBoundingClientRect();
			return rect.top >= button.top && rect.bottom <= button.bottom;
		});
		expect(fits).toBe(true);
	});
}
