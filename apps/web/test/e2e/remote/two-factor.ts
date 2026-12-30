import { api, mailFor } from '../remote-http.ts';
import { password, signInOnDevice } from '../remote-access.ts';
import { createHmac } from 'node:crypto';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { physiotherapyTenant } from './practice.ts';
import { test } from './devices.ts';
import { partyOps } from './contact-rows.ts';

export function twoFactorTests() {
	/** The six-digit code an authenticator app shows for this key now (RFC 6238: SHA-1, 30 seconds). */
	function totp(key: string): string {
		const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
		const bits = [...key.replace(/=+$/u, '').toUpperCase()].map((c) =>
			alphabet.indexOf(c).toString(2).padStart(5, '0'),
		);
		const secret = Buffer.from(
			bits
				.join('')
				.match(/.{8}/gu)!
				.map((byte) => parseInt(byte, 2)),
		);
		const counter = Buffer.alloc(8);
		counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
		const mac = createHmac('sha1', secret).update(counter).digest();
		const offset = mac[mac.length - 1] & 15;
		return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
	}

	test(
		'a tenant that requires two-factor sign-in opens for a member only after they have set it up',
		{ tag: ['@auth', '@settings', '@sync'] },
		async ({ page }) => {
			const stamp = newId<string>();
			const staffEmail = `mfa-staff-${stamp}@example.ch`;
			const admin = await physiotherapyTenant(`mfa-admin-${stamp}@example.ch`, 'Physio Sicher');
			// A contact that reaches the staff member's device only through sync.
			await api('POST', '/sync/write', {
				token: admin,
				body: { ops: partyOps(newId<string>(), { firstName: 'Sina', lastName: 'Synchron' }) },
			});
			const setup = await api<{ secret: string }>('POST', '/me/two-factor/setup', { token: admin });
			await api('POST', '/me/two-factor/enable', { token: admin, body: { code: totp(setup.secret) } });
			await api('POST', '/tenant/settings', { token: admin, body: { requireTwoFactor: true } });
			const { roles } = await api<{ roles: { id: string; kind: string }[] }>('GET', '/tenant/team', { token: admin });
			await api('POST', '/tenant/invitations', {
				token: admin,
				body: { email: staffEmail, roleId: roles.find((role) => role.kind === 'administrator')!.id },
			});
			const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(staffEmail, /Einladung/))![1];
			await api('POST', `/invitations/${invitation}/accept`, { body: { firstName: 'Mia', lastName: 'Neu', password } });

			// She signs in: the setup instead of the workspace, and none of the tenant's data on the device.
			await signInOnDevice(page, staffEmail);
			await expect(page.getByRole('heading', { name: 'Zwei-Faktor-Anmeldung einrichten' })).toBeVisible();
			await expect(page.getByText('«Physio Sicher» verlangt von allen', { exact: false })).toBeVisible();
			await page.getByRole('button', { name: 'Jetzt einrichten' }).click();
			const key = (await page.getByText(/^[A-Z2-7]{16,}$/u).textContent())!.trim();
			await page.getByLabel('Code', { exact: true }).fill(totp(key));
			await page.getByRole('button', { name: 'Bestätigen' }).click();
			await expect(page.getByText('Die Zwei-Faktor-Anmeldung ist aktiv.')).toBeVisible();
			await expect(page.getByText('Bewahre diese einmaligen Wiederherstellungscodes sicher auf.')).toBeVisible();
			await page.getByRole('button', { name: 'Weiter zum Arbeitsbereich' }).click();

			// With her factor the tenant admits her: the workspace opens and its data syncs.
			await page.goto('/#/contacts');
			await expect(page.getByRole('link', { name: 'Sina Synchron' })).toBeVisible({ timeout: 20_000 });
		},
	);
}
