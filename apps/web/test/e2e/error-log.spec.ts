import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.VITE_API_URL, 'Exercises the demo backend; the API has its integration test');

test(
	'an unhandled error reaches the error log of the backoffice',
	{ tag: ['@settings', '@shell'] },
	async ({ page }) => {
		await page.goto('/');
		await page.evaluate(() => localStorage.clear());
		await page.goto('/#/login');
		await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
		// Before anyone is signed in: a fault nothing catches, twice, and a rejected promise nobody handles.
		await page.evaluate(() => {
			for (let i = 0; i < 2; i++) setTimeout(() => void (undefined as unknown as { name: string }).name);
			void Promise.reject(new RangeError('Invalid time value'));
		});
		// The platform's super administrator of the demo lands in the backoffice, which keeps the log for this start.
		await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page).toHaveURL(/#\/admin/);
		const log = page.getByRole('region', { name: 'Fehlerprotokoll' });
		await expect(log.getByText('RangeError: Invalid time value', { exact: true })).toBeVisible();
		const fault = log.getByRole('row').filter({ hasText: /TypeError: .*undefined/ });
		await expect(fault).toHaveCount(1);
		await expect(fault).toContainText('/login');
		// The stack opens under the message.
		await fault.locator('summary').click();
		await expect(fault.locator('pre')).toBeVisible();
		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		}
	},
);

test(
	'platform support names the selected workspace and can be cancelled on a phone',
	{ tag: ['@auth', '@settings'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 780 });
		await page.goto('/#/login');
		await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		const search = page.getByRole('searchbox', { name: 'Mandant suchen' });
		await search.fill('Stille Physio');
		const row = page.getByRole('row').filter({ hasText: 'Stille Physio' });
		await expect(row.getByRole('switch')).toHaveCount(4);
		const values = await row
			.locator('dd')
			.evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().top));
		expect(new Set(values).size).toBe(1);
		await row.getByRole('button', { name: 'Als Admin ansehen' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('Stille Physio');
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(page).toHaveURL(/#\/admin/);
		const flag = row.getByRole('switch').first();
		const previous = await flag.getAttribute('aria-checked');
		await flag.click();
		await expect(flag).not.toHaveAttribute('aria-checked', previous!);
		await flag.click();
		await expect(flag).toHaveAttribute('aria-checked', previous!);
		await search.fill('nichts gefunden');
		await expect(page.getByText('Keine Treffer.')).toBeVisible();
	},
);
test(
	'a workspace administrator has no access to platform controls',
	{ tag: ['@auth', '@settings'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/admin');
		await expect(page.getByText('Kein Zugriff')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Als Admin ansehen' })).toHaveCount(0);
		await expect(page.getByRole('region', { name: 'Fehlerprotokoll' })).toHaveCount(0);
	},
);

test(
	'super administrator unlocks complimentary tenant access and billing reflects it',
	{ tag: ['@settings', '@layout'] },
	async ({ page }) => {
		await page.goto('/#/login');
		await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page).toHaveURL(/#\/admin/);

		const row = page.getByRole('row').filter({ hasText: 'Stille Physio' });
		await row.getByRole('button', { name: 'Freigaben' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByText('Mandant verwalten')).toBeVisible();
		await dialog.getByRole('switch', { name: 'Kostenlos freigeschaltet' }).click();
		await dialog.getByLabel('Interne Begründung').fill('Partnerlizenz Pilot');
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(dialog).toBeHidden();
		await expect(row.getByText('Kostenlos', { exact: true })).toBeVisible();
		await expect(row.getByText('Partnerlizenz Pilot')).toBeVisible();

		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		}

		await row.getByRole('button', { name: 'Als Admin ansehen' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Als Admin ansehen' }).click();
		await page.goto('/#/settings/billing');
		await expect(page.getByText('Kostenlos', { exact: true })).toBeVisible();
		await expect(page.getByText('Partnerlizenz Pilot')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Abo wechseln' })).toHaveCount(0);
	},
);

test(
	'super administrator provisions a complimentary tenant with administrator invitations',
	{ tag: ['@settings', '@layout'] },
	async ({ page }) => {
		await page.goto('/#/login');
		await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page).toHaveURL(/#\/admin/);

		await page.getByRole('button', { name: 'Mandant erstellen' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByText('Neuen Mandanten bereitstellen')).toBeVisible();
		await dialog.getByLabel('Mandantenname').fill('Homecare24 Test');
		await dialog.getByLabel('Interne Begründung').fill('Partnerlizenz');
		await dialog.getByLabel('Strasse').fill('Martinsbruggstrasse');
		await dialog.getByLabel('Nr.').fill('85');
		await dialog.getByLabel('PLZ').fill('9016');
		await dialog.getByLabel('Ort').fill('St. Gallen');
		await dialog.getByLabel('Vorname').first().fill('Aulona');
		await dialog.getByLabel('E-Mail-Adresse').first().fill('owner-a@example.ch');
		await dialog.getByRole('button', { name: 'Administrator hinzufügen' }).click();
		await dialog.getByLabel('Vorname').nth(1).fill('Besmir');
		await dialog.getByLabel('E-Mail-Adresse').nth(1).fill('owner-b@example.ch');
		await dialog.getByRole('button', { name: 'Mandant bereitstellen' }).click();

		await expect(dialog.getByText('«Homecare24 Test» ist bereit')).toBeVisible();
		await expect(dialog.getByText('Aulona · owner-a@example.ch')).toBeVisible();
		await expect(dialog.getByText('Besmir · owner-b@example.ch')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Link kopieren' })).toHaveCount(2);

		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		}

		await dialog.getByRole('button', { name: 'Fertig' }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByRole('row').filter({ hasText: 'Homecare24 Test' })).toBeVisible();
	},
);

test(
	'focused Spitex mode narrows sidebar, clients, and settings cleanly',
	{ tag: ['@settings', '@layout'] },
	async ({ page }) => {
		await page.goto('/#/login');
		await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page).toHaveURL(/#\/admin/);

		const row = page.getByRole('row').filter({ hasText: 'Stille Spitex Seeland' });
		await row.getByRole('switch', { name: /Fokussierte Spitex-Ansicht/ }).click();
		await row.getByRole('button', { name: 'Als Admin ansehen' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Als Admin ansehen' }).click();
		await expect(page).toHaveURL(/#\/dashboard/);

		const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
		await expect(nav.getByRole('link', { name: 'Kalender' })).toBeVisible();
		await expect(nav.getByRole('link', { name: 'Zeiterfassung' })).toBeVisible();
		await expect(nav.getByRole('link', { name: 'Klient:innen' })).toBeVisible();
		await expect(nav.getByRole('link', { name: 'Team' })).toBeVisible();
		for (const hidden of [
			'Übersicht',
			'Kontakte',
			'Dokumente',
			'Verträge',
			'Finanzen',
			'Mail',
			'Auswertungen',
			'Aktivitäten',
		]) {
			await expect(nav.getByRole('link', { name: hidden })).toHaveCount(0);
		}

		await nav.getByRole('link', { name: 'Klient:innen' }).click();
		await expect(page).toHaveURL(/#\/spitex\/clients/);
		const main = page.getByRole('main');
		await expect(main.getByRole('link', { name: 'Leistungen' })).toHaveCount(0);
		await expect(main.getByRole('link', { name: 'Zeiterfassung' })).toHaveCount(0);

		await page.getByRole('link', { name: 'Einstellungen' }).click();
		await expect(page).toHaveURL(/#\/settings/);
		const settingsNav = page.getByRole('navigation', { name: 'Einstellungen' });
		await expect(settingsNav.getByRole('link', { name: 'Profil' })).toBeVisible();
		await expect(settingsNav.getByRole('link', { name: 'Firma' })).toBeVisible();
		await expect(settingsNav.getByRole('link', { name: 'Team' })).toBeVisible();
		await expect(settingsNav.getByRole('link', { name: 'Rollen & Rechte' })).toBeVisible();
		for (const hidden of ['Dokumentenspeicher', 'E-Mail', 'Abo & Rechnungen', 'Datenschutz']) {
			await expect(settingsNav.getByRole('link', { name: hidden })).toHaveCount(0);
		}

		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		}
	},
);
