import { expect, test } from '@playwright/test';

test('shows and hides the entered password without submitting the form', { tag: '@auth' }, async ({ page }) => {
	await page.goto('/#/login');
	const field = page.getByLabel('Passwort', { exact: true });
	const toggle = page.getByRole('button', { name: 'Passwort anzeigen' });
	await expect(field).toHaveAttribute('type', 'password');
	await field.fill('Beispiel-123!');
	await toggle.click();
	await expect(field).toHaveAttribute('type', 'text');
	const hide = page.getByRole('button', { name: 'Passwort verbergen' });
	await expect(hide).toHaveText('Passwort verbergen');
	await hide.focus();
	await page.keyboard.press('Space');
	await expect(field).toHaveAttribute('type', 'password');
	await expect(field).toHaveValue('Beispiel-123!');
	await expect(toggle).toHaveText('Passwort anzeigen');
	await expect(page).toHaveURL(/#\/login$/);
});

test(
	'keeps the first invalid sign-in and registration field in view and describes the terms error',
	{ tag: '@auth' },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 658 });
		await page.goto('/#/login');
		const email = page.getByLabel('E-Mail-Adresse');
		const password = page.getByLabel('Passwort', { exact: true });
		await expect(email).toHaveAttribute('autocomplete', 'username');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(email).toBeFocused();
		await expect(email).toHaveAttribute('aria-invalid', 'true');
		await email.fill('lea@example.org');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(password).toBeFocused();
		await page.getByRole('link', { name: 'Konto erstellen' }).click();
		await expect(password).toHaveAttribute('minlength', process.env.VITE_API_URL ? '10' : '8');
		await expect(
			page.getByText(process.env.VITE_API_URL ? 'Mindestens 10 Zeichen.' : 'Mindestens 8 Zeichen.'),
		).toBeVisible();
		await page.getByRole('button', { name: 'Konto erstellen' }).click();
		await expect(page.getByLabel('Vorname')).toBeFocused();
		await page.getByLabel('Vorname').fill('Lea');
		await page.getByLabel('Nachname').fill('Beispiel');
		await email.fill('lea@example.org');
		await password.fill('PasswortBeispiel2026!');
		await page.getByRole('button', { name: 'Konto erstellen' }).click();
		const terms = page.getByRole('checkbox');
		await expect(terms).toBeFocused();
		await expect(terms).toHaveAccessibleDescription(/Bitte akzeptiere/);
		await expect(terms).toBeInViewport();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	},
);
test(
	'reveals demo accounts with the keyboard and fills credentials without submitting',
	{ tag: '@auth' },
	async ({ page }) => {
		test.skip(!!process.env.VITE_API_URL, 'Demo only');
		await page.goto('/#/login');
		await page.setViewportSize({ width: 320, height: 600 });
		const account = page.getByRole('button', { name: /sandra.roth@stille.ch/ });
		await expect(account).toBeHidden();
		await page.getByText('Demo-Zugänge', { exact: true }).press('Enter');
		await account.click();
		await expect(page.getByLabel('E-Mail-Adresse')).toBeFocused();
		await expect(page.getByLabel('E-Mail-Adresse')).toHaveValue('sandra.roth@stille.ch');
		await expect(page.getByLabel('Passwort', { exact: true })).toHaveAttribute('type', 'password');
		await expect(page).toHaveURL(/#\/login$/);
	},
);
test(
	'keeps registration feedback in the selected language without resetting the form',
	{ tag: '@auth' },
	async ({ page }) => {
		await page.goto('/#/signup');
		const password = page.locator('#password');
		const terms = page.getByRole('checkbox');
		await page.getByLabel('Vorname').fill('Lea');
		await page.getByLabel('Nachname').fill('Beispiel');
		await page.getByLabel('E-Mail-Adresse').fill('lea@example.org');
		await password.fill('kurz');
		await password.press('Tab');
		await expect(password).toHaveAccessibleDescription(/Zu kurz/);

		await page
			.getByRole('button', { name: /^Sprachen/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(password).toHaveAccessibleDescription(/Too short/);
		await expect(password).toHaveValue('kurz');
		await expect(password).toHaveAttribute('aria-invalid', 'true');
		await password.fill('PasswortBeispiel2026!');
		await expect(password).toHaveAttribute('aria-invalid', 'false');
		await expect(password).not.toHaveAccessibleDescription(/Too short/);
		await page.getByRole('button', { name: 'Create account' }).click();
		await expect(terms).toHaveAccessibleDescription(/Please accept/);

		await page
			.getByRole('button', { name: /^Languages/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
		await expect(terms).toHaveAccessibleDescription(/Bitte akzeptiere/);
		await expect(password).toHaveValue('PasswortBeispiel2026!');
		await terms.click();
		await expect(terms).not.toHaveAccessibleDescription(/Bitte akzeptiere/);
		await expect(page).toHaveURL(/#\/signup$/);
	},
);
