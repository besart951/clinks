import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');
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
		await code.fill('000000');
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
