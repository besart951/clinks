import { mailFor } from '../remote-http.ts';
import { signUpAndOnboard, password } from '../remote-access.ts';
import { employmentEntryFlow } from '../employment-entries.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { test } from './devices.ts';

export function onboardingTests() {
	test(
		'continues from email verification to a fresh sign-in with the second factor',
		{ tag: '@auth' },
		async ({ page }) => {
			// The integration suite covers the server transition. Exercise both client responses without depending on a legacy account.
			const verificationId = newId();
			let verified = false;
			await page.route('**/auth/refresh', (route) => route.fulfill({ status: 401 }));
			await page.route('**/auth/sign-in', (route) =>
				route.fulfill({
					json: verified ? { status: 'two_factor', challengeId: newId() } : { status: 'verify_email', verificationId },
				}),
			);
			const delayed = Promise.withResolvers<void>();
			await page.route('**/auth/verify-email', async (route) => {
				const input = route.request().postDataJSON();
				expect(input.verificationId).toBe(verificationId);
				if (input.code === '111111') await delayed.promise;
				verified = input.code === '654321';
				return route.fulfill(
					verified
						? {
								status: 401,
								json: { error: { code: 'error.verified_sign_in_required', message: 'Please sign in.' } },
							}
						: { status: 400, json: { error: { code: 'error.ws.invalid_code', message: 'Code invalid.' } } },
				);
			});
			const signIn = async () => {
				await page.getByLabel('E-Mail-Adresse').fill('second-factor@example.ch');
				await page.getByLabel('Passwort', { exact: true }).fill(password);
				await page.getByRole('button', { name: 'Anmelden' }).click();
			};
			await page.goto('/#/login');
			await signIn();
			const code = page.getByLabel('Code');
			await code.fill('000000');
			await page.getByRole('button', { name: 'Bestätigen' }).click();
			await expect(page.getByText('Der Code ist ungültig.', { exact: true })).toBeVisible();
			await expect(code).toHaveAccessibleDescription('Der Code ist ungültig.');
			await expect(code).toBeFocused();
			await expect(code).toHaveValue('000000');
			await expect(page.getByRole('link', { name: 'Zurück zur Anmeldung' })).toBeVisible();
			await code.fill('111111');
			await expect(code).toHaveAttribute('aria-invalid', 'false');
			await expect(code).not.toHaveAttribute('aria-describedby', 'code-error');
			const confirm = page.getByRole('button', { name: 'Bestätigen' });
			await confirm.click();
			try {
				await expect(confirm).toBeDisabled();
				await code.fill('654321');
			} finally {
				delayed.resolve();
			}
			await expect(confirm).toBeEnabled();
			await expect(code).toHaveValue('654321');
			await expect(code).toHaveAttribute('aria-invalid', 'false');
			await expect(page.getByText('Der Code ist ungültig.')).toHaveCount(0);
			await confirm.click();
			await expect(code).toHaveCount(0);
			await page.getByRole('link', { name: 'Anmelden' }).click();
			await signIn();
			await expect(page).toHaveURL(/#\/two-factor/);
			await expect(page.getByLabel('Code')).toBeVisible();
		},
	);

	test(
		'signs up against the API, onboards, survives a reload and signs out',
		{ tag: ['@auth', '@contacts', '@settings', '@smoke'] },
		async ({ page }, info) => {
			test.setTimeout(120_000);
			const email = `e2e-${Date.now()}@example.ch`;
			await signUpAndOnboard(page, email, 'E2E Praxis');
			await expect(page.getByText('E2E Praxis').first()).toBeVisible();

			expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('eyJ'); // no token in storage
			await page.reload();
			await expect(page).toHaveURL(/#\/dashboard/);
			await expect(page.getByText('E2E Praxis').first()).toBeVisible();

			await test.step('preserves business contact details and international addresses when removing an employer', () =>
				employmentEntryFlow(page, info));

			await test.step('offers only what the server carries out: billing at the provider, deletion through support', async () => {
				await page.goto('/#/settings/privacy');
				await expect(page.getByText('Die Löschung deines Benutzerkontos verlangst du beim Support.')).toBeVisible();
				await expect(page.getByRole('link', { name: 'Zu Hilfe & Support' })).toBeVisible();
				await expect(page.getByRole('button', { name: 'Konto endgültig löschen' })).toHaveCount(0);
				await page.goto('/#/settings/billing');
				await expect(page.getByRole('button', { name: 'Abo und Rechnungen verwalten' })).toBeVisible();
				await expect(page.getByText('Zahlungsmethode')).toHaveCount(0);
			});

			// With changes still waiting for upload, signing out asks first (and the test browser would cancel that):
			// wait until everything is saved, as a careful user would.
			await expect(page.getByRole('status', { name: 'Sync-Status' })).toContainText('Alles gespeichert', {
				timeout: 30_000,
			});
			await page.getByRole('button', { name: 'Kontomenü' }).click();
			await page.getByRole('menuitem', { name: 'Abmelden' }).click();
			// Signing out wipes the local database first, which takes a moment on a slow runner.
			await expect(page).toHaveURL(/#\/login/, { timeout: 15_000 });
			await page.reload();
			await expect(page).toHaveURL(/#\/login/);
			await test.step('offers a reset link for the signed-out account', async () => {
				await page.getByLabel('E-Mail-Adresse').fill(email);
				await page.getByRole('link', { name: 'Passwort vergessen?' }).click();
				await expect(page.getByLabel('E-Mail-Adresse')).toHaveValue(email);
				await page.getByRole('button', { name: 'Link senden' }).click();
				await expect(page.getByText('Öffne den Link darin', { exact: false })).toBeVisible();
				await expect(page.getByLabel('Code', { exact: true })).toHaveCount(0);
				const resetToken = /token=([A-Za-z0-9_%-]+)/.exec(await mailFor(email, /Passwort/i))?.[1];
				if (!resetToken) throw new Error('Missing password reset link');
				const link = '/#/forgot-password?token=' + resetToken;
				await page.setViewportSize({ width: 320, height: 750 });
				await page.goto(link);
				const field = page.getByLabel('Neues Passwort', { exact: true });
				const save = page.getByRole('button', { name: 'Passwort setzen' });
				await field.fill('NeuesBeispiel-123!');
				await save.click();
				await expect(page.getByRole('status').filter({ hasText: 'Dein Passwort wurde geändert' })).toBeVisible();
				await page.reload();
				await field.fill('NochEinBeispiel-456!');
				await save.click();
				const retry = page.getByRole('button', { name: 'Neuen Link anfordern' });
				await expect(retry).toBeFocused();
				await expect(field).toHaveCount(0);
				await retry.click();
				await expect(page.getByLabel('E-Mail-Adresse')).toBeFocused();
				await expect(page).toHaveURL(/#\/forgot-password$/);
			});
		},
	);
}
