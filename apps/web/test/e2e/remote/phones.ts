import { password } from '../remote-access.ts';
import { acceptInvitation } from '../remote-sync.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { practiceInvitation } from './practice.ts';
import { test } from './devices.ts';

export function phonesTests() {
	test(
		'displays the two phone digits and keeps recovery accessible after denial',
		{ tag: '@auth' },
		async ({ page }) => {
			const challengeId = newId(),
				secret = 's'.repeat(43);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.route('**/auth/refresh', (r) => r.fulfill({ status: 401 }));
			await page.route('**/auth/sign-in', (r) =>
				r.fulfill({ json: { status: 'two_factor', challengeId, phone: { number: '07', secret } } }),
			);
			await page.route('**/auth/phone', (r) => {
				expect(r.request().postDataJSON()).toEqual({ challengeId, secret });
				return r.fulfill({ json: { status: 'denied' } });
			});
			await page.goto('/#/login');
			await page.getByLabel('E-Mail-Adresse').fill('phone@example.ch');
			await page.getByLabel('Passwort', { exact: true }).fill(password);
			await page.getByRole('button', { name: 'Anmelden' }).click();
			await expect(page.getByText('07', { exact: true })).toBeVisible();
			expect(page.url()).not.toContain(secret);
			await expect(page.getByText('Anfrage abgelehnt oder abgelaufen.')).toBeVisible();
			await expect(page.getByLabel('Authenticator- oder Notfallcode')).toBeEditable();
			await page.getByRole('button', { name: 'Abbrechen' }).click();
			await expect(page).toHaveURL(/#\/login/);
		},
	);

	test(
		'shows a pending phone until activation on desktop and mobile',
		{ tag: ['@auth', '@settings'] },
		async ({ page }) => {
			const email = `phone-link-${newId<string>()}@example.ch`;
			await acceptInvitation(page, await practiceInvitation(email, 'Praxis Biel'), password);
			let stage = 'idle';
			const phone = { id: newId<string>(), label: 'Android Testgerät', current: false };
			await page.route('**/me/phones', (route) =>
				route.fulfill({
					json: { awaitingConfirmation: stage === 'scanned', devices: stage === 'active' ? [phone] : [], requests: [] },
				}),
			);
			await page.goto('/#/settings/profile');
			const details = page.locator('details').filter({ hasText: 'Geräte und Sicherheit' }).last();
			await details.locator('summary').click();
			await details.getByLabel('Passwort').fill(password);
			await details.getByRole('button', { name: 'Gerät verknüpfen' }).click();
			const qr = details.getByRole('img', { name: 'Gerät verknüpfen' });
			await expect(qr).toBeVisible();
			for (const width of [1440, 390, 320]) {
				await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
				expect(
					await qr.evaluate(
						(el) => el.getBoundingClientRect().right <= el.closest('details')!.getBoundingClientRect().right,
					),
				).toBe(true);
			}
			stage = 'scanned';
			await expect(details.getByRole('status')).toContainText('QR-Code gescannt');
			await expect(qr).toHaveCount(0);
			await expect(details.getByText(phone.label)).toHaveCount(0);
			stage = 'active';
			await expect(details.getByText(phone.label)).toBeVisible();
			await expect(details.getByText(/QR-Code gescannt/)).toHaveCount(0);
		},
	);
}
