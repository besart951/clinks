import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the demo backend; remote.spec.ts covers the API');

test(
	'a tenant requires two-factor sign-in: a member without it sets it up before the workspace opens',
	{ tag: '@settings' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/settings/team');
		const required = page.getByRole('switch', { name: 'Zwei-Faktor-Anmeldung für alle verlangen' });
		// Without a factor of their own, the administrator cannot require one of everyone.
		await required.click();
		await expect(page.getByText('Richte zuerst deine eigene Zwei-Faktor-Anmeldung im Profil ein.')).toBeVisible();
		await expect(required).not.toBeChecked();

		await page.goto('/#/settings/profile');
		await page.getByRole('button', { name: 'Aktivieren' }).click();
		await page.getByLabel('Code', { exact: true }).fill('123456');
		await page.getByRole('button', { name: 'Bestätigen' }).click();
		await expect(page.getByText('Aktiv: Bei der Anmeldung braucht es zusätzlich einen Code.')).toBeVisible();
		await page.goto('/#/settings/team');
		await required.click();
		await expect(required).toBeChecked();

		// Another member signs in on this device: instead of the workspace, the setup.
		await page.evaluate(() => localStorage.removeItem('clinks.workspace.session'));
		await page.goto('about:blank');
		await page.goto('/#/login');
		await page.getByLabel('E-Mail-Adresse').fill('daniel.moser@spitex-seeland.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page.getByRole('heading', { name: 'Zwei-Faktor-Anmeldung einrichten' })).toBeVisible();
		await expect(page.getByText('«Stille Spitex Seeland» verlangt von allen', { exact: false })).toBeVisible();
		await expect(page.getByRole('navigation')).toHaveCount(0);
		await page.getByRole('button', { name: 'Jetzt einrichten' }).click();
		await page.getByLabel('Code', { exact: true }).fill('123456');
		await page.getByRole('button', { name: 'Bestätigen' }).click();
		await expect(page.getByText('Die Zwei-Faktor-Anmeldung ist aktiv.')).toBeVisible();
		await page.getByRole('button', { name: 'Weiter zum Arbeitsbereich' }).click();
		await expect(page.getByRole('navigation').first()).toBeVisible();
	},
);
