import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

async function changeLanguage(page: Page, locale: 'en-US' | 'de-CH') {
	const english = locale === 'en-US';
	await page
		.getByRole('button', { name: english ? /^Sprachen/ : /^Languages/ })
		.first()
		.click();
	await page.getByRole('menuitemradio', { name: english ? 'English' : /Deutsch/ }).click();
}

for (const expired of [false, true]) {
	test('shows ' + (expired ? 'an expired' : 'a valid') + ' invitation at 320px', { tag: '@auth' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/team');
		const path = await page.locator('a[href*="/invitation/"]').first().getAttribute('href');
		if (expired) await page.clock.setSystemTime(new Date('2026-12-01T09:00:00Z'));
		await page.setViewportSize({ width: 320, height: 740 });
		await page.goto(path!);
		if (expired) {
			await expect(page.getByText('Die Einladung ist abgelaufen.')).toBeVisible();
			await expect(page.getByText(/um einen neuen Link/)).toBeVisible();
			await expect(page.getByRole('button', { name: 'Einladung annehmen' })).toHaveCount(0);
			await expect(page.getByText('lea.graf@stille.ch')).toHaveCount(0);
			await expect(page.getByRole('link', { name: 'Zurück zur Anmeldung' })).toBeVisible();
		} else {
			await expect(page.getByText('lea.graf@stille.ch')).toBeVisible();
			await page.getByLabel('Vorname').fill('Lea');
			await page.getByLabel('Nachname').fill('Graf');
			await page.getByLabel('Passwort', { exact: true }).fill('TestEinladung2026!');
			await page.getByRole('button', { name: 'Einladung annehmen' }).click();
			await expect(page).toHaveURL(/#\/(dashboard|login)/);
		}
	});
}
test(
	'recovers from an invalid verification code and moves focus with onboarding',
	{ tag: '@auth' },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 734 });
		await page.goto('/#/signup');
		await page.getByLabel('Vorname').fill('Pia');
		await page.getByLabel('Nachname').fill('Beispiel');
		await page.getByLabel('E-Mail-Adresse').fill('pia.beispiel@example.org');
		await page.getByLabel('Passwort', { exact: true }).fill('TestBeispiel2026!');
		await page.getByRole('checkbox').check();
		await page.getByRole('button', { name: 'Konto erstellen' }).click();
		const code = page.getByLabel('Code', { exact: true });
		await code.fill('111222');
		await page.getByRole('button', { name: 'Bestätigen' }).click();
		await expect(code).toHaveAttribute('aria-invalid', 'true');
		await expect(code).toBeFocused();
		await changeLanguage(page, 'en-US');
		await expect(code).toHaveAccessibleDescription('The code is invalid.');
		await expect(code).toHaveValue('111222');
		await changeLanguage(page, 'de-CH');
		await expect(code).toHaveAccessibleDescription('Der Code ist ungültig.');
		await code.fill('000000');
		await expect(code).toHaveAttribute('aria-invalid', 'false');
		await expect(code).toHaveAccessibleDescription('Im Prototyp lautet der Code 000000.');
		await expect(page.getByText('Der Code ist ungültig.')).toHaveCount(0);
		await page.getByRole('button', { name: 'Bestätigen' }).click();
		await page.getByLabel('Mandantenname').fill('Beispiel'.repeat(9));
		const next = page.getByRole('button', { name: 'Weiter', exact: true });
		await next.click();
		await expect(page.getByRole('button', { pressed: true }).first()).toBeFocused();
		await next.click();
		await next.click();
		await expect(page.getByLabel('E-Mail-Adressen')).toBeFocused();
		await page.getByRole('button', { name: 'Später einladen' }).click();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		await expect(page.getByRole('button', { name: 'Arbeitsbereich erstellen' })).toBeInViewport();
	},
);

test('keeps the reason for an invalid invitation in the selected language', { tag: '@auth' }, async ({ page }) => {
	await page.goto('/#/invitation/01904200-4910-7000-8000-000000012311');
	const failure = page.getByRole('alert');
	await expect(failure).toContainText('Die Einladung ist ungültig.');
	await changeLanguage(page, 'en-US');
	await expect(failure).toContainText('The invitation is invalid.');
	await expect(failure).toContainText('Ask the person who invited you');
	await expect(page.getByRole('button', { name: 'Accept invitation' })).toHaveCount(0);
});

test(
	'switches languages on sign-in and reset errors without clearing or submitting the form',
	{ tag: '@auth' },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 740 });
		await page.goto('/#/login');
		const email = 'anna.muster@example.org';
		await page.getByLabel('E-Mail-Adresse').fill(email);
		await page.getByLabel('Passwort', { exact: true }).fill('NurEinBeispiel');
		await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
		await expect(page.getByRole('alert')).toContainText('E-Mail oder Passwort ist ungültig.');
		await changeLanguage(page, 'en-US');
		await expect(page.getByRole('alert')).toContainText('Email or password is invalid.');
		await expect(page.getByLabel('Email address')).toHaveValue(email);
		await changeLanguage(page, 'de-CH');
		await page.getByRole('link', { name: 'Passwort vergessen?' }).click();
		await page.getByLabel('E-Mail-Adresse').fill('besi@stille.ch');
		await page.getByRole('button', { name: 'Code senden' }).click();
		const code = page.getByLabel('Code', { exact: true });
		await code.fill('111222');
		await page.getByLabel('Neues Passwort', { exact: true }).fill('Beispiel2026!');
		await page.getByRole('button', { name: 'Passwort setzen' }).click();
		await expect(code).toBeFocused();
		await changeLanguage(page, 'en-US');
		await expect(code).toHaveAccessibleDescription('The code is invalid.');
		await expect(page.getByText(/Der Code ist ungültig/)).toHaveCount(0);
		await expect(code).toHaveValue('111222');
		await code.fill('000000');
		await expect(code).toHaveAttribute('aria-invalid', 'false');
		await expect(code).toHaveAccessibleDescription('In the prototype the code is 000000.');
		await expect(page.getByText('The code is invalid.')).toHaveCount(0);
	},
);
