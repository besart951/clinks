import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function teamSettingsTests() {
	test(
		'copies only the company identifiers without starting an edit',
		{ tag: '@settings' },
		async ({ page, context }) => {
			await context.grantPermissions(['clipboard-write', 'clipboard-read']);
			await signIn(page);
			await page.goto('/#/settings');
			const company = page.getByRole('region', { name: 'Firmendaten' });
			await expect(company.getByRole('button', { name: /kopieren/ })).toHaveCount(3);
			for (const label of ['IBAN', 'QR-IBAN (optional)', 'MWST-Nummer']) {
				const copy = company.getByRole('button', { name: '«' + label + '» kopieren', exact: true });
				const row = company
					.locator('[data-inline-field]')
					.filter({ has: page.getByRole('button', { name: '«' + label + '» kopieren' }) });
				await row.hover();
				await copy.click();
				const value = await row.locator('button').first().innerText();
				await expect
					.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll(' ', ''))
					.toBe(value.replaceAll(' ', ''));
				await expect(company.getByRole('textbox')).toHaveCount(0);
			}
			await page.setViewportSize({ width: 320, height: 844 });
			await expect(company.getByRole('button', { name: '«IBAN» kopieren' })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
		},
	);

	test('sets the QR-IBAN and the payment term for invoices', { tag: ['@settings', '@finance'] }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings');
		const invoicing = page.getByRole('region', { name: 'Rechnungen' });
		await expect(invoicing).toBeVisible();
		await invoicing.getByRole('button', { name: '30', exact: true }).click();
		await invoicing.getByRole('textbox', { name: 'Zahlungsfrist in Tagen' }).fill('20');
		await page.keyboard.press('Enter');
		await expect(page.getByText('Zahlungsfrist in Tagen gespeichert')).toBeVisible();
		await page.goto('/#/finance/invoices/new');
		await expect(page.getByLabel('Zahlungsfrist', { exact: true })).toHaveValue('20');
	});

	test(
		'signs a team member out and deactivates them, handing their visits back to the plan',
		{ tag: ['@settings', '@spitex'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/settings/team');
			const row = (name: string) => page.getByRole('row').filter({ hasText: name });
			await expect(row('Ruth Gerber')).toContainText('Seit über 30 Tagen nicht angemeldet');
			await expect(row('Fatma Yilmaz')).toContainText('Geräte: 1');

			await row('Fatma Yilmaz').getByRole('button', { name: 'Weitere Aktionen' }).click();
			await page.getByRole('menuitem', { name: 'Von allen Geräten abmelden' }).click();
			await page.getByRole('dialog').getByRole('button', { name: 'Von allen Geräten abmelden' }).click();
			await expect(row('Fatma Yilmaz')).toContainText('Geräte: 0');

			await row('Daniel Moser').getByRole('button', { name: 'Weitere Aktionen' }).click();
			await page.getByRole('menuitem', { name: 'Deaktivieren' }).click();
			const dialog = page.getByRole('dialog', { name: 'Daniel Moser deaktivieren?' });
			await expect(dialog).toContainText(/Künftige Einsätze: \d+/);
			await expect(dialog.getByRole('checkbox', { name: /Offene Einsätze/ })).toBeChecked();
			await dialog.getByRole('button', { name: 'Deaktivieren' }).click();
			await expect(row('Daniel Moser')).toContainText('Inaktiv');
			const history = page.getByRole('region', { name: 'Letzte Änderungen' });
			await expect(history).toContainText('hat Daniel Moser deaktiviert');
			await expect(history).toContainText('hat Fatma Yilmaz von allen Geräten abgemeldet');
		},
	);

	test(
		'groups the rights of each role by booked product and resets a template role',
		{ tag: ['@settings', '@auth'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/roles');
			// The matrix compares all roles. Stille Physio has no Spitex: no Spitex section, the reception's Spitex right rests.
			await page.getByRole('button', { name: 'Matrix-Vergleich' }).click();
			const matrix = page.getByRole('table', { name: 'Rechte pro Rolle, nach Produkt gruppiert' });
			await expect(matrix.getByRole('rowheader', { name: 'Physio', exact: true })).toBeVisible();
			await expect(matrix.getByRole('rowheader', { name: 'Spitex', exact: true })).toHaveCount(0);
			await expect(matrix.getByRole('columnheader', { name: /Empfang/ }).first()).toContainText(
				'Ruht, nicht gebucht: Spitex',
			);

			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/settings/roles');
			// The detail view: the roles by kind on the left, one role's rights per section on the right.
			const list = page.getByRole('navigation', { name: 'Rollen & Rechte' });
			await expect(list.getByRole('heading', { name: /Branchen-Vorlagen/ })).toBeVisible();
			await list.getByRole('button', { name: /Spitex-Pflege/ }).click();
			await expect(page.getByText('Vorlage Spitex', { exact: true })).toBeVisible();
			await expect(page.getByRole('heading', { name: 'Physio', exact: true })).toHaveCount(0);
			await expect(page.getByText('Nicht gebucht und ausgeblendet: Physio.')).toBeVisible();
			const contacts = page.getByRole('radiogroup', { name: 'Kontakte' });
			await expect(contacts.getByRole('radio', { name: 'Kein Zugriff' })).toBeChecked();
			await contacts.getByText('Sehen').click();
			await expect(contacts.getByRole('radio', { name: 'Sehen' })).toBeChecked();
			await page
				.getByRole('region', { name: 'Ungespeicherte Änderungen' })
				.getByRole('button', { name: 'Speichern' })
				.click();
			await expect(page.getByText('Rolle gespeichert')).toBeVisible();
			await page.reload();
			await list.getByRole('button', { name: /Spitex-Pflege/ }).click();
			await expect(contacts.getByRole('radio', { name: 'Sehen' })).toBeChecked();
			await page.getByRole('button', { name: 'Auf Vorlage zurücksetzen' }).click();
			await expect(page.getByText('Rolle auf Vorlage zurückgesetzt')).toBeVisible();
			await expect(contacts.getByRole('radio', { name: 'Kein Zugriff' })).toBeChecked();
			await expect(page.getByRole('switch', { name: 'Nur eigene Einsätze, in freigegebenen Wochen' })).toBeChecked();
			// Quick settings per section, and the search with «Nur aktive Rechte».
			await page
				.getByRole('group', { name: 'Schnellwahl für Grundfunktionen' })
				.getByRole('button', { name: 'Alles sehen' })
				.click();
			await expect(
				page.getByRole('radiogroup', { name: 'Kalender' }).getByRole('radio', { name: 'Sehen' }),
			).toBeChecked();
			await page.getByRole('button', { name: 'Verwerfen' }).click();
			await page.getByRole('switch', { name: 'Nur aktive Rechte' }).click();
			await expect(page.getByRole('radiogroup', { name: 'Kalender' })).toHaveCount(0);
			await page.getByRole('switch', { name: 'Nur aktive Rechte' }).click();

			// A protected role is shown, not changed; a copy of it becomes a role of the workspace's own.
			await list.getByRole('button', { name: /Administrator/ }).click();
			// Its rights are text, not switches that do nothing; the lock says why.
			await expect(page.getByRole('radiogroup', { name: 'Kontakte' })).toHaveCount(0);
			await page.locator('#role-form h2').getByRole('button', { name: 'Geschützte Rolle' }).click();
			await expect(
				page.getByText('Geschützte Rolle: Die Rechte lassen sich ansehen, nicht ändern.', { exact: false }),
			).toBeVisible();
			await page.keyboard.press('Escape');
			await page.getByRole('button', { name: 'Duplizieren' }).click();
			await expect(page.getByLabel('Name der Rolle')).toHaveValue('Administrator (Kopie)');
			await page
				.getByRole('region', { name: 'Ungespeicherte Änderungen' })
				.getByRole('button', { name: 'Speichern' })
				.click();
			await expect(list.getByRole('button', { name: /Administrator \(Kopie\)/ })).toBeVisible();
			await page.getByRole('tab', { name: /Mitglieder/ }).click();
			await expect(page.getByText('Noch niemand hat diese Rolle.')).toBeVisible();
		},
	);
}
