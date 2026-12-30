import { expect, test } from '@playwright/test';
import { addContactField, addContactSection, signIn } from '../helpers.ts';

export function contactsTests() {
	test('creates a contact and opens its page', { tag: '@contacts' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts?new=1');
		await page.getByLabel('Vorname').fill('Lea');
		await page.getByLabel('Nachname').fill('Prototyp');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Lea Prototyp' })).toBeVisible();
		await page.goto('/#/contacts');
		await page.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Prototyp');
		await expect(page.getByRole('link', { name: 'Lea Prototyp' })).toBeVisible();
	});

	test('shows field errors from the shared validation', { tag: '@contacts' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts?new=1');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByText('Dieses Feld ist erforderlich.')).toBeVisible();
		const lastName = page.getByLabel('Nachname', { exact: true });
		await expect(lastName).toBeFocused();
		await expect(lastName).toHaveAccessibleDescription('Dieses Feld ist erforderlich.');
		await lastName.fill('Keller');
		await expect(lastName).toHaveAttribute('aria-invalid', 'false');
		await expect(page.getByText('Dieses Feld ist erforderlich.')).toHaveCount(0);
		await lastName.fill('');
		await expect(page.getByText('Dieses Feld ist erforderlich.')).toHaveCount(0);
	});

	test(
		'merges duplicates in three columns: equal values greyed, others taken by arrow or by dragging',
		{ tag: '@contacts' },
		async ({ page }) => {
			await signIn(page);
			for (const [firstName, phone] of [
				['Dora', '032 111 11 11'],
				['Dorothea', '079 222 22 22'],
			]) {
				await page.goto('/#/contacts?new=1');
				await page.getByLabel('Vorname').fill(firstName);
				await page.getByLabel('Nachname').fill('Doppelt');
				await addContactField(page, 'E-Mail');
				await page.getByRole('textbox', { name: 'E-Mail' }).fill('dora.doppelt@example.ch');
				await addContactField(page, 'Telefon');
				await page.getByRole('textbox', { name: 'Telefon' }).fill(phone);
				await page.getByRole('button', { name: 'Speichern' }).click();
				await expect(page.getByRole('heading', { level: 1, name: `${firstName} Doppelt` })).toBeVisible();
			}
			await page.goto('/#/contacts');
			await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Doppelt');
			const boxes = page.getByRole('checkbox', { name: /Doppelt auswählen/ });
			// Both rows first: `all()` does not wait for the list to settle.
			await expect(boxes).toHaveCount(2);
			for (const box of await boxes.all()) await box.check();
			await page.getByRole('region', { name: 'Auswahl' }).getByRole('button', { name: 'Zusammenführen' }).click();
			const dialog = page.getByRole('dialog', { name: 'Kontakte zusammenführen' });
			await expect(dialog.getByText('1 Felder unterscheiden sich.')).toBeVisible();
			// Equal values offer nothing to take.
			await expect(dialog.getByRole('button', { name: /als Nachname übernehmen/ })).toHaveCount(0);
			const name = dialog.getByRole('textbox', { name: 'Vorname' });
			const first = await name.inputValue();
			const other = first === 'Dora' ? 'Dorothea' : 'Dora';
			await dialog.getByRole('button', { name: `«${other}» als Vorname übernehmen` }).click();
			await expect(name).toHaveValue(other);
			await dialog.getByRole('button', { name: `«${first}» als Vorname übernehmen` }).dragTo(name);
			await expect(name).toHaveValue(first);
			await name.fill('Dorli');
			await dialog.getByRole('button', { name: '2 Kontakte zusammenführen' }).click();
			await expect(dialog).toBeHidden();
			await expect(page.getByRole('main').getByRole('link', { name: /Doppelt/ })).toHaveCount(1);
			await page.getByRole('main').getByRole('link', { name: 'Dorli Doppelt' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Dorli Doppelt' })).toBeVisible();
			// The e-mail both had is there once; the phone numbers of both stay with the contact, stored with +41.
			await expect(page.getByRole('main').getByText('dora.doppelt@example.ch')).toHaveCount(1);
			await expect(page.getByRole('main').getByText('+41 32 111 11 11')).toBeVisible();
			await expect(page.getByRole('main').getByText('+41 79 222 22 22')).toBeVisible();
		},
	);

	test('edits master data in place and collapses sections', { tag: '@contacts' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts?new=1');
		await page.getByLabel('Vorname').fill('Inline');
		await page.getByLabel('Nachname').fill('Test');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Inline Test' })).toBeVisible();

		// Click the value, type, Enter saves; the toast offers undo.
		await page.getByRole('button', { name: 'Test', exact: true }).click();
		await page.getByRole('textbox', { name: 'Nachname' }).fill('Direkt');
		await page.keyboard.press('Enter');
		await expect(page.getByRole('heading', { level: 1, name: 'Inline Direkt' })).toBeVisible();
		await expect(page.getByText('Nachname gespeichert')).toBeVisible();

		// Empty sections stay hidden until «Feld hinzufügen» opens one; cancelling hides it again.
		await expect(page.getByRole('button', { name: /^Adressen/ })).toHaveCount(0);
		await addContactSection(page, 'Adresse');
		const address = page.getByRole('form', { name: 'Adresse hinzufügen' });
		await expect(address.getByRole('combobox', { name: 'Kontext' })).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('button', { name: /^Adressen/ })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Feld hinzufügen' })).toBeFocused();

		// Addresses have a section of their own. A street typed with its number is split; Enter saves the form.
		await addContactSection(page, 'Adresse');
		await expect(address.getByRole('combobox', { name: 'Kontext' })).toBeFocused();
		await address.getByLabel('Strasse').fill('Bahnhofstrasse 57');
		await address.getByLabel('PLZ').fill('3255');
		await address.getByLabel('Ort').fill('Rapperswil BE');
		await page.keyboard.press('Enter');
		await expect(page.getByText('Adresse hinzugefügt')).toBeVisible();
		await expect(page.getByRole('listitem').filter({ hasText: 'Bahnhofstrasse 57, 3255 Rapperswil BE' })).toContainText(
			'Privat',
		);
		await expect(
			page.getByRole('link', { name: '«Bahnhofstrasse 57, 3255 Rapperswil BE» in Google Maps öffnen (neuer Tab)' }),
		).toHaveAttribute(
			'href',
			'https://www.google.com/maps/search/?api=1&query=Bahnhofstrasse%2057%2C%203255%20Rapperswil%20BE',
		);
		await expect(page.getByRole('button', { name: 'Adresse hinzufügen' })).toBeFocused();

		// Escape restores the value without saving.
		await page.getByRole('button', { name: 'Direkt', exact: true }).click();
		await page.getByRole('textbox', { name: 'Nachname' }).fill('Verworfen');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('heading', { level: 1, name: 'Inline Direkt' })).toBeVisible();

		// Accordion sections fold away and remember it.
		const master = page.getByRole('button', { name: 'Stammdaten' });
		await expect(master).toHaveAttribute('aria-expanded', 'true');
		await master.click();
		await expect(master).toHaveAttribute('aria-expanded', 'false');
		await page.reload();
		await expect(page.getByRole('button', { name: 'Stammdaten' })).toHaveAttribute('aria-expanded', 'false');
	});

	test(
		'keeps several contact points per contact: an invoice goes to the main billing e-mail',
		{ tag: ['@contacts', '@finance'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			await page.getByLabel('Vorname').fill('Rita');
			await page.getByLabel('Nachname').fill('Rechnung');
			await addContactField(page, 'E-Mail');
			await page.getByRole('textbox', { name: 'E-Mail' }).fill('rita.privat@example.ch');
			await addContactField(page, 'Adresse');
			await page.getByRole('textbox', { name: 'Strasse' }).fill('Seeweg 4');
			await page.getByRole('textbox', { name: 'PLZ' }).fill('2502');
			await page.getByRole('textbox', { name: 'Ort', exact: true }).fill('Biel');
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Rita Rechnung' })).toBeVisible();
			const contactId = /contacts\/([^/?]+)/.exec(page.url())![1];

			// What the contact form took is the first entry of each section, in the private context.
			const points = page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) });
			const row = (text: string) => points.getByRole('listitem').filter({ hasText: text });
			await expect(row('rita.privat@example.ch')).toContainText('E-Mail · Privat');
			await expect(page.getByRole('listitem').filter({ hasText: 'Seeweg 4, 2502 Biel' })).toContainText('Privat');

			// The shared validation answers in the form, at the field; Escape closes the form without saving.
			await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
			const form = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
			await expect(form.getByRole('combobox', { name: 'Kanal' })).toBeFocused();
			await form.getByRole('textbox', { name: 'E-Mail' }).fill('keine-adresse');
			await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			await expect(form.getByText('Bitte gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
			await expect(form.getByRole('textbox', { name: 'E-Mail' })).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(form).toHaveCount(0);
			await expect(points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' })).toBeFocused();

			const addBillingMail = async (email: string) => {
				await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
				await form.getByRole('combobox', { name: 'Kontext' }).click();
				await page.getByRole('option', { name: 'Rechnung' }).click();
				await form.getByRole('textbox', { name: 'E-Mail' }).fill(email);
				await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
				await expect(row(email)).toContainText('E-Mail · Rechnung');
			};
			// The first billing e-mail is the main one; a single entry of its kind carries no mark.
			await addBillingMail('rechnung@example.ch');
			await expect(row('rechnung@example.ch')).not.toContainText('Haupteintrag');
			await addBillingMail('buchhaltung@example.ch');
			await expect(row('rechnung@example.ch')).toContainText('Haupteintrag');
			await expect(row('buchhaltung@example.ch')).not.toContainText('Haupteintrag');

			// The second one takes over as the main entry.
			await points.getByRole('button', { name: 'Aktionen für rechnung@example.ch' }).click();
			await expect(page.getByRole('menuitem', { name: 'Als Haupteintrag festlegen' })).toHaveCount(0);
			await page.keyboard.press('Escape');
			await points.getByRole('button', { name: 'Aktionen für buchhaltung@example.ch' }).click();
			await page.getByRole('menuitem', { name: 'Als Haupteintrag festlegen' }).click();
			await expect(page.getByText('Haupteintrag geändert')).toBeVisible();
			await expect(row('buchhaltung@example.ch')).toContainText('Haupteintrag');
			await expect(row('rechnung@example.ch')).not.toContainText('Haupteintrag');

			// An entry is edited in its row.
			await points.getByRole('button', { name: 'Aktionen für rita.privat@example.ch' }).click();
			await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
			const edit = page.getByRole('form', { name: 'Kontaktpunkt bearbeiten' });
			await expect(edit.getByRole('textbox', { name: 'E-Mail' })).toBeFocused();
			await edit.getByRole('textbox', { name: 'E-Mail' }).fill('rita@example.ch');
			await page.keyboard.press('Enter');
			await expect(page.getByText('E-Mail gespeichert')).toBeVisible();
			await expect(row('rita@example.ch')).toContainText('E-Mail · Privat');
			await expect(points.getByRole('button', { name: 'Aktionen für rita@example.ch' })).toBeFocused();

			// The invoice is addressed to the contact and sent to the main billing e-mail.
			await page.goto(`/#/finance/invoices/new?contact=${contactId}`);
			await page.getByLabel('Beschreibung').first().fill('Beratung');
			await page.getByLabel('Preis CHF').first().fill('150');
			await page.getByLabel('Preis CHF').first().blur();
			await page.getByRole('button', { name: 'Rechnung stellen' }).click();
			await expect(page.getByText('PDF/A archiviert')).toBeVisible();
			const number = (await page.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
			await page.getByRole('button', { name: 'Senden', exact: true }).click();
			const dialog = page.getByRole('dialog', { name: `Rechnung ${number} senden` });
			await expect(dialog.getByLabel('An', { exact: true })).toHaveValue('buchhaltung@example.ch');
			await page.keyboard.press('Escape');

			// Removing the main entry can be undone; without it the other billing e-mail is used.
			await page.goto(`/#/contacts/${contactId}`);
			await points.getByRole('button', { name: 'Aktionen für buchhaltung@example.ch' }).click();
			await page.getByRole('menuitem', { name: 'Entfernen' }).click();
			await expect(row('buchhaltung@example.ch')).toHaveCount(0);
			await page.getByRole('button', { name: 'Rückgängig' }).click();
			await expect(row('buchhaltung@example.ch')).toContainText('Haupteintrag');
		},
	);

	test(
		'reveals and hides a masked inline value with the keyboard without editing it',
		{ tag: ['@physio', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/physio');
			await page.getByRole('table').getByRole('link').first().click();
			const fields = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
			await fields.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: 'AHV-Nr.' }).click();
			const input = fields.getByRole('textbox', { name: 'AHV-Nr.' });
			const number = '756.1234.5678.97';
			await input.fill(number);
			await input.press('Enter');
			await fields.getByRole('button', { name: 'Anzeigen' }).press('Space');
			await expect(fields.getByRole('button', { name: number })).toBeVisible();
			await fields.getByRole('button', { name: 'Verbergen' }).press('Enter');
			await expect(fields.getByRole('button', { name: number })).toHaveCount(0);
			await expect(input).toHaveCount(0);
		},
	);

	test(
		'remounts dynamic contact detail pages when params change and resets views on tenant switch',
		{ tag: ['@contacts', '@shell', '@auth', '@smoke'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/contacts');
			const links = page.locator('main a[href*="#/contacts/"]');
			await expect(links.nth(1)).toBeVisible();
			const firstHref = (await links.nth(0).getAttribute('href'))!;
			const secondHref = (await links.nth(1).getAttribute('href'))!;

			await page.goto('/' + firstHref.replace(/^\/?/, ''));
			const heading = page.getByRole('heading', { level: 1 });
			await expect(heading).toBeVisible();
			const firstName = (await heading.innerText()).trim();
			// Direct param navigation from one contact detail page to another without leaving the route pattern.
			await page.goto('/' + secondHref.replace(/^\/?/, ''));
			await expect(heading).not.toHaveText(firstName);
			await expect(heading).not.toHaveText('');

			// Switching tenants resets the open view cleanly.
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await expect(page.getByRole('button', { name: 'Arbeitsbereich' })).toContainText('Stille Spitex Seeland');
		},
	);
}
