import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses populated demo workspaces.');

async function rejectDiscard(page: Page, name = 'Änderungen verwerfen?') {
	await page.keyboard.press('Escape');
	const confirmation = page.getByRole('dialog', { name });
	await confirmation.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(confirmation).toHaveCount(0);
}

for (const width of [390, 1440]) {
	test.describe('CRUD at ' + width, () => {
		test.use({ viewport: { width, height: width === 390 ? 844 : 900 }, hasTouch: width === 390 });

		for (const [route, title, tag] of [
			['/#/calendar', 'Neuer Termin', '@calendar'],
			['/#/calendar?view=board&types=tasks', 'Neue Aufgabe', '@planner'],
			['/#/mail', 'Neue Mail', '@mail'],
		] as const) {
			test('continues editing after cancelling close in ' + title, { tag }, async ({ page }) => {
				await signIn(page);
				await page.goto(route);
				const mail = tag === '@mail';
				await page.getByRole('button', { name: title, exact: true }).filter({ visible: true }).first().click();
				const form = page.getByRole('dialog', { name: title });
				const field = form.getByLabel(mail ? 'Betreff' : 'Titel', { exact: true });
				await field.fill('Rückruf am Montag');
				await rejectDiscard(page, mail ? 'Entwurf speichern?' : undefined);
				await expect(field).toHaveValue('Rückruf am Montag');
				await field.fill('Rückruf am Freitag');
				if (mail) {
					await form.getByRole('combobox', { name: 'Dokument anhängen' }).click();
					await page.getByRole('option').first().click();
					await form.getByRole('button', { name: 'Als Entwurf speichern' }).click();
					const warning = page.getByRole('dialog', { name: 'Entwurf speichern?' });
					await expect(warning).toContainText('Anhänge werden im Entwurf nicht gespeichert');
					await warning.getByRole('button', { name: 'Abbrechen' }).click();
					await expect(field).toHaveValue('Rückruf am Freitag');
				}
				await page.keyboard.press('Escape');
				await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
				await expect(form).toBeHidden();
			});
		}

		test('keeps the receipt and reveals a saved expense outside the filter', { tag: '@finance' }, async ({ page }) => {
			await signIn(page);
			await page.goto('/#/finance/expenses');
			const main = page.getByRole('main');
			await main.getByRole('combobox', { name: 'Status' }).click();
			await page.getByRole('option', { name: 'Verbucht' }).click();
			await main.getByRole('button', { name: 'Neue Ausgabe' }).click();
			const form = page.getByRole('dialog', { name: 'Neue Ausgabe' });
			const name = 'Büromaterial für die neue Zweigstelle am Bahnhof';
			await form.getByLabel('Beschreibung').fill(name);
			await form.getByLabel(/Betrag inkl/).fill('25.50');
			await form
				.locator('input[type=file]')
				.setInputFiles({ name: 'Falsche-Abrechnung.pdf', mimeType: 'application/pdf', buffer: Buffer.from('test') });
			await rejectDiscard(page);
			await expect(form.getByText('Falsche-Abrechnung.pdf')).toBeVisible();
			await form.getByRole('button', { name: 'Auswahl entfernen' }).click();
			await form.getByRole('button', { name: 'Speichern' }).click();
			await expect(main.getByRole('combobox', { name: 'Status' })).toHaveText('Verbucht');
			await main.getByRole('button', { name: 'Ausgabe anzeigen' }).click();
			const record = main.getByRole('button', { name, exact: true });
			await expect(record).toBeFocused();
			await expect(record).toBeInViewport();
			await record.click();
			const edit = page.getByRole('dialog', { name: 'Ausgabe bearbeiten' });
			await edit.getByLabel('Beschreibung').fill('Material Einkauf');
			await edit.getByRole('button', { name: 'Speichern' }).click();
			const row = main.getByRole('row').filter({ hasText: 'Material Einkauf' });
			await row.getByRole('button', { name: /Aktionen für/ }).click();
			await page.getByRole('menuitem', { name: 'Löschen' }).click();
			await expect(row).toHaveCount(0);
			await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
			await expect(row).toBeVisible();
		});

		test(
			'keeps mail text until discarded and inserts into the current template',
			{ tag: '@mail' },
			async ({ page }) => {
				await signIn(page);
				await page.goto('/#/mail/templates');
				const create = page.getByRole('button', { name: 'Neue Vorlage' });
				await create.click();
				const d = page.getByRole('dialog', { name: 'Neue Vorlage' });
				const subject = d.getByLabel('Betreff', { exact: true });
				await subject.fill('Alter Betreff');
				await rejectDiscard(page);
				await expect(subject).toHaveValue('Alter Betreff');
				await d.getByRole('button', { name: 'Abbrechen' }).click();
				await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
				await create.click();
				await d.getByRole('button', { name: 'Vorname' }).click();
				await expect(subject).toHaveValue('');
				await expect(d.getByLabel('Nachricht')).toHaveValue('{vorname}');
				await d.getByLabel('Name', { exact: true }).fill('Termin Rückfrage');
				await subject.fill('Frage zum Termin');
				await d.getByRole('button', { name: 'Speichern' }).click();
				const row = page.getByRole('listitem').filter({ hasText: 'Termin Rückfrage' });
				await row.getByText('Termin Rückfrage').click();
				const edit = page.getByRole('dialog');
				await expect(edit.getByLabel('Nachricht')).toHaveValue('{vorname}');
				await edit.getByLabel('Nachricht').fill('Hallo {vorname}');
				await edit.getByRole('button', { name: 'Speichern' }).click();
				await row.getByText('Termin Rückfrage').click();
				await expect(edit.getByLabel('Nachricht')).toHaveValue('Hallo {vorname}');
				await page.keyboard.press('Escape');
				await row.getByRole('button', { name: /Aktionen für/ }).click();
				await page.getByRole('menuitem', { name: 'Löschen' }).click();
				await expect(row).toHaveCount(0);
				await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
				await expect(row).toBeVisible();
			},
		);

		for (const [path, role] of [
			['physio', 'Patient:in'],
			['spitex/clients', 'Klient:in'],
		] as const) {
			test(
				'finds the new ' + role + ' back in the correct directory',
				{ tag: ['@contacts', path === 'physio' ? '@physio' : '@spitex'] },
				async ({ page }) => {
					await signIn(page);
					if (path === 'spitex/clients') {
						if (width === 390) await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
						await page.getByRole('button', { name: 'Arbeitsbereich', exact: true }).click();
						await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
						await expect(page.getByText('Stille Spitex Seeland', { exact: true }).first()).toBeVisible();
					}
					await page.goto('/#/' + path);
					const name = 'Neue:r ' + role;
					await page.getByRole('main').getByRole('button', { name, exact: true }).click();
					const form = page.getByRole('dialog', { name, exact: true });
					await expect(form.getByRole('tab', { name: 'Firma' })).toHaveCount(0);
					await expect(form.getByRole('switch', { name: role })).toHaveCount(0);
					await form.getByLabel('Vorname').fill('Rosa');
					await form.getByLabel('Nachname').fill('Testablauf');
					await rejectDiscard(page);
					await expect(form.getByLabel('Nachname')).toHaveValue('Testablauf');
					await form.getByRole('button', { name: 'Speichern' }).click();
					await expect(page).toHaveURL(new RegExp('#/' + path + '/[0-9a-f-]+'));
					await page.goto('/#/' + path);
					await expect(page.getByRole('main').getByText('Rosa Testablauf', { exact: true }).first()).toBeVisible();
				},
			);
		}
	});
}
