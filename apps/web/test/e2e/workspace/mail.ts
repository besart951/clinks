import { expect, test } from '@playwright/test';
import { addContactField, signIn } from '../helpers.ts';

export function mailTests() {
	test(
		'sets up a sender domain and a business sender that invoices go out from',
		{ tag: ['@settings', '@finance', '@mail'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/mail');
			await page.getByLabel('Domain', { exact: true }).fill('praxis-sonne.ch');
			await page.getByRole('button', { name: 'Domain hinzufügen' }).click();
			const domain = page.getByRole('article', { name: 'praxis-sonne.ch' });
			await expect(domain.getByText('Ausstehend')).toBeVisible();
			const pending = page.getByText('Ausstehend · 1');
			await expect(pending).toBeVisible();
			const records = domain.getByRole('list', { name: 'DNS-Einträge für praxis-sonne.ch' });
			await expect(records.getByRole('listitem')).toHaveCount(3);
			await expect(records).toContainText('v=spf1 include:_spf.clinks.ch ~all');
			await expect(records).toContainText(/clinks-\w+\._domainkey\.praxis-sonne\.ch/);
			await domain.getByRole('button', { name: 'Prüfen' }).click();
			await expect(domain.getByText('Bestätigt')).toBeVisible();
			await expect(pending).toBeHidden();

			await page.getByRole('button', { name: 'Geschäftsabsender' }).click();
			const dialog = page.getByRole('dialog', { name: 'Geschäftsabsender' });
			await dialog.getByLabel('Adresse').fill('rechnung@other.ch');
			await dialog.getByRole('button', { name: 'Speichern' }).click();
			await expect(dialog.getByText(/Die Adresse muss auf einer eingetragenen Domain/)).toBeVisible();
			await dialog.getByLabel('Adresse').fill('rechnung@praxis-sonne.ch');
			await dialog.getByLabel('Anzeigename').fill('Praxis Sonne Buchhaltung');
			await dialog.getByRole('button', { name: 'Speichern' }).click();
			await expect(dialog).toBeHidden();
			const sender = page.getByRole('listitem').filter({ hasText: 'rechnung@praxis-sonne.ch' });
			await expect(sender).toContainText('Aktiv');
			await expect(page.getByRole('term').filter({ hasText: 'Versand-Status' })).toBeVisible();
			await expect(page.getByText('Eigene Domain')).toBeVisible();
			await page.getByRole('button', { name: 'Ablage-Adresse erstellen' }).click();
			await expect(page.getByText(/^ablage-[a-z0-9]{10}@in\.clinks\.ch$/)).toBeVisible();

			// Invoices now go out from it (in the demo: Mail › Gesendet).
			await page.goto('/#/finance/invoices/new');
			await page.getByRole('combobox').first().click();
			await page.getByRole('option').nth(1).click();
			await page.getByLabel('Beschreibung').first().fill('Behandlung');
			await page.getByLabel('Preis CHF').first().fill('80');
			await page.getByLabel('Preis CHF').first().blur();
			await page.getByRole('button', { name: 'Rechnung stellen' }).click();
			await expect(page.getByText('PDF/A archiviert')).toBeVisible();
			await page.getByRole('button', { name: 'Senden', exact: true }).click();
			await page.getByRole('dialog').getByRole('button', { name: 'Senden' }).click();
			await expect(page.getByRole('dialog')).toBeHidden();
			await expect(page.getByText(/^Physio · von|^Sicherer Link · von/).first()).toBeVisible();
			await page.goto('/#/mail');
			await page.getByRole('button', { name: /^Gesendet/ }).click();
			await page
				.getByText(/^Rechnung \d{4}-\d{4} von/)
				.first()
				.click();
			await expect(page.getByText('Praxis Sonne Buchhaltung').first()).toBeVisible();
		},
	);

	test('takes a sent mail back with «Senden rückgängig» and opens it again', { tag: '@mail' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/mail');
		await page.getByRole('button', { name: 'Neue Mail' }).click();
		const sheet = page.getByRole('dialog', { name: 'Neue Mail' });
		await sheet.getByLabel('An', { exact: true }).fill('zurueck@example.org');
		await sheet.getByLabel('An', { exact: true }).press('Enter');
		await sheet.getByLabel('Betreff').fill('Doch noch nicht');
		await sheet.getByRole('button', { name: 'Senden' }).click();
		await expect(sheet).toBeHidden();
		await page.getByRole('button', { name: 'Senden rückgängig' }).click();
		await expect(page.getByText('Nicht gesendet – die Mail ist wieder offen')).toBeVisible();
		await expect(sheet.getByLabel('Betreff')).toHaveValue('Doch noch nicht');
		// Closing it offers to keep it as a draft: it was taken back, not sent.
		await sheet.getByRole('button', { name: 'Schliessen' }).click();
		await page
			.getByRole('dialog', { name: 'Entwurf speichern?' })
			.getByRole('button', { name: 'Als Entwurf speichern' })
			.click();
		await page.getByRole('button', { name: /^Entwürfe/ }).click();
		await expect(page.getByText('Doch noch nicht')).toHaveCount(1);
		await page.getByRole('button', { name: /^Gesendet/ }).click();
		await expect(page.getByText('Doch noch nicht')).toHaveCount(0);
	});

	test(
		'sends a template to two recipients, each with their placeholders filled, and an attachment',
		{ tag: ['@mail', '@documents'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/mail');
			await page.getByRole('button', { name: 'Neue Mail' }).click();
			const sheet = page.getByRole('dialog', { name: 'Neue Mail' });
			const to = sheet.getByLabel('An', { exact: true });
			await to.fill('example');
			const suggestion = sheet.locator('ul button').first();
			const [name] = (await suggestion.innerText()).split('\n');
			await suggestion.click();
			await to.fill('neu@example.org');
			await to.press('Enter');
			await sheet.getByRole('button', { name: 'Vorlagen' }).click();
			await page.getByRole('menuitem', { name: 'Terminbestätigung' }).click();
			await expect(sheet.getByLabel('Betreff')).toHaveValue('Ihr Termin bei {firma}');
			await expect(sheet.getByTestId('placeholder-hint')).toBeVisible();
			await sheet.getByRole('combobox', { name: 'Dokument anhängen' }).click();
			const document = page.getByRole('option').first();
			const attachment = await document.innerText();
			await document.click();
			await expect(sheet.getByRole('button', { name: `${attachment} entfernen` })).toBeVisible();
			await sheet.getByRole('button', { name: 'Senden' }).click();
			await expect(page.getByText('2 Mails in Versand gegeben')).toBeVisible();
			await expect(sheet).toBeHidden();

			await page.getByRole('button', { name: /^Gesendet/ }).click();
			const sent = page.getByText(/^Ihr Termin bei /);
			await expect(sent).toHaveCount(2);
			await expect(sent.first()).not.toContainText('{firma}');
			await page
				.getByRole('button')
				.filter({ hasText: name.trim() })
				.filter({ hasText: 'Ihr Termin bei' })
				.first()
				.click();
			await expect(page.getByRole('article').getByText(`Guten Tag ${name.trim()}`)).toBeVisible();
		},
	);

	test(
		'turns on appointment reminders for the workspace and off for one contact',
		{ tag: ['@calendar', '@settings', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/mail');
			const card = page.locator('[data-slot=card]').filter({ has: page.getByRole('heading', { name: 'Termine' }) });
			await expect(card.getByLabel('Stunden vorher')).toBeDisabled();
			await card.getByRole('switch').nth(1).click();
			await card.getByLabel('Stunden vorher').fill('48');
			await card.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByText('Terminmails gespeichert')).toBeVisible();
			await page.reload();
			await expect(card.getByLabel('Stunden vorher')).toHaveValue('48');

			await page.goto('/#/contacts?new=1');
			await page.getByLabel('Vorname').fill('Rita');
			await page.getByLabel('Nachname').fill('Termin');
			await addContactField(page, 'E-Mail');
			await page.getByRole('textbox', { name: 'E-Mail' }).fill('rita.termin@example.ch');
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Rita Termin' })).toBeVisible();
			const mails = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Terminmails' }) });
			await expect(mails.getByRole('switch')).toBeChecked();
			await mails.getByRole('switch').click();
			await expect(page.getByText('Terminmails ausgeschaltet')).toBeVisible();
			await expect(mails.getByRole('switch')).not.toBeChecked();
		},
	);

	test(
		'writes to a contact’s address in CLinks or the mail program, and remembers the choice',
		{ tag: ['@contacts', '@mail'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			await page.getByLabel('Vorname').fill('Mona');
			await page.getByLabel('Nachname').fill('Mail');
			await addContactField(page, 'E-Mail');
			await page.getByRole('textbox', { name: 'E-Mail' }).fill('mona.mail@example.ch');
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Mona Mail' })).toBeVisible();

			await page.getByRole('button', { name: 'E-Mail an mona.mail@example.ch schreiben' }).click();
			const ask = page.getByRole('dialog', { name: 'E-Mail schreiben' });
			await expect(ask.getByRole('button', { name: /Mit dem Mail-Programm des Geräts/ })).toBeVisible();
			for (const viewport of [
				{ width: 1440, height: 900 },
				{ width: 390, height: 844 },
				{ width: 320, height: 568 },
			]) {
				await page.setViewportSize(viewport);
				await expect
					.poll(() =>
						ask.evaluate((dialog) => {
							const bounds = dialog.getBoundingClientRect();
							const options = [...dialog.querySelectorAll('button')].filter(
								(b) => b.textContent?.includes('schreiben') || b.textContent?.includes('Mail-Programm'),
							);
							return (
								options.length === 2 &&
								options.every((button) => {
									const rect = button.getBoundingClientRect();
									return (
										rect.left >= bounds.left &&
										rect.right <= bounds.right &&
										button.scrollWidth <= button.clientWidth + 1
									);
								}) &&
								dialog.scrollWidth <= dialog.clientWidth + 1
							);
						}),
					)
					.toBe(true);
				await page.screenshot({ path: test.info().outputPath('mail-' + viewport.width + '.png') });
			}
			await page.setViewportSize({ width: 1400, height: 900 });
			await ask.getByRole('checkbox').check();
			await ask.getByRole('button', { name: /In CLinks schreiben/ }).click();
			const compose = page.getByRole('dialog', { name: 'Neue Mail' });
			await expect(compose.getByText('mona.mail@example.ch')).toBeVisible();
			await compose.getByRole('button', { name: 'Schliessen' }).click();

			// Remembered: straight to the compose sheet; the profile can change it back.
			await page.getByRole('button', { name: 'E-Mail an mona.mail@example.ch schreiben' }).click();
			await expect(page.getByRole('dialog', { name: 'Neue Mail' })).toBeVisible();
			await expect(page.getByRole('dialog', { name: 'E-Mail schreiben' })).toHaveCount(0);
			await page.goto('/#/settings/profile');
			await expect(page.getByLabel('E-Mails schreiben mit')).toContainText('CLinks');
		},
	);
}
