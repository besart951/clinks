import { employmentEntryFlow } from './employment-entries.ts';
import { expect, test, type Page } from '@playwright/test';
import { failOnCspViolations } from './csp-guard.ts';
import { readFileSync } from 'node:fs';
import { linkAttempts } from '@clinks/domain/invoicing';
import { qrReference } from '@clinks/domain/qr-bill';
import {
	selectNewsletterAddress,
	addContactField,
	addContactSection,
	signIn,
	switchAccount,
	waitForToastGone,
	dragOnto,
} from './helpers.ts';

failOnCspViolations();

test('signs in with a demo account and lands on the dashboard', { tag: ['@auth', '@shell'] }, async ({ page }) => {
	await signIn(page);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Besi');
	await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
});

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
});

test('adds a task to the board', { tag: '@planner' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=board&types=tasks');
	await page.getByRole('button', { name: 'Aufgabe in «Zu erledigen» hinzufügen' }).click();
	// The field takes the focus: typing right away works.
	await expect(page.getByLabel('Titel eingeben und Enter drücken')).toBeFocused();
	await page.keyboard.type('Prototyp testen');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('region', { name: 'Zu erledigen' }).getByText('Prototyp testen')).toBeVisible();
});

test('drags a task to another column and undoes the move', { tag: '@planner' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/planner');
	const todo = page.getByRole('region', { name: 'Zu erledigen' });
	const doing = page.getByRole('region', { name: 'In Arbeit' });
	const card = todo.getByRole('listitem').first();
	const title = (await card.locator('.line-clamp-2').innerText()).trim();
	const from = (await card.boundingBox())!;
	const to = (await doing.getByRole('list').boundingBox())!;
	await page.mouse.move(from.x + 20, from.y + 20);
	await page.mouse.down();
	await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
	await expect(card).toHaveAttribute('data-lifted', '');
	await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 12 });
	await page.mouse.up();
	await expect(doing.getByRole('button', { name: title })).toBeVisible();
	await expect(todo.getByRole('button', { name: title })).toHaveCount(0);
	await expect(page.getByText('Verschoben nach «In Arbeit»')).toBeVisible();
	await page.getByRole('button', { name: 'Rückgängig' }).click();
	await expect(todo.getByRole('button', { name: title })).toBeVisible();
});

test('moves a task with Alt + arrow keys', { tag: '@planner' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/planner');
	const todo = page.getByRole('region', { name: 'Zu erledigen' });
	const button = todo.getByRole('listitem').first().getByRole('button');
	const title = (await button.locator('.line-clamp-2').innerText()).trim();
	await button.focus();
	await page.keyboard.press('Alt+ArrowRight');
	const moved = page.getByRole('region', { name: 'In Arbeit' }).getByRole('button', { name: title });
	await expect(moved).toBeFocused();
	await expect(page.getByRole('status').filter({ hasText: `«${title}» in In Arbeit` })).toBeAttached();
});

test(
	'names new folders right in the tree and moves a folder by drag & drop',
	{ tag: '@documents' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/documents');
		const tree = page.getByRole('navigation', { name: 'Ordner', exact: true });
		// The header is interactive before the asynchronously loaded tree is mounted.
		await expect(tree).toBeVisible();
		// «Neuer Ordner» opens a name field in the tree, not a dialog; Enter creates the folder.
		for (const name of ['Projekt Alpha', 'Ablage Beta']) {
			await page.getByRole('button', { name: 'Neuer Ordner' }).first().click();
			const field = tree.getByRole('textbox', { name: 'Name des neuen Ordners in «Alle Dateien»' });
			await expect(field).toBeFocused();
			await expect(page.getByRole('dialog')).toHaveCount(0);
			await field.fill(name);
			await field.press('Enter');
			await expect(tree.getByRole('button', { name: name, exact: true })).toBeVisible();
			await expect(field).toHaveCount(0);
		}
		// A subfolder: the field appears under its parent, which opens; Escape cancels.
		await tree.getByRole('button', { name: 'Unterordner in «Projekt Alpha» anlegen' }).click();
		await tree.getByRole('textbox').press('Escape');
		await expect(tree.getByRole('textbox')).toHaveCount(0);
		await tree.getByRole('button', { name: 'Unterordner in «Projekt Alpha» anlegen' }).click();
		await tree.getByRole('textbox', { name: 'Name des neuen Ordners in «Projekt Alpha»' }).fill('Offerten Gamma');
		await tree.getByRole('button', { name: 'Speichern' }).click();
		await expect(tree.getByRole('button', { name: 'Ordner «Projekt Alpha» zuklappen' })).toBeVisible();
		await expect(tree.getByRole('button', { name: 'Offerten Gamma', exact: true })).toBeVisible();
		// Renaming works the same way, from the folder's menu.
		await tree.getByRole('button', { name: 'Aktionen für «Ablage Beta»' }).click();
		await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
		const rename = tree.getByRole('textbox', { name: 'Neuer Name für «Ablage Beta»' });
		await expect(rename).toHaveValue('Ablage Beta');
		await rename.fill('Ablage Delta');
		await rename.press('Enter');
		await expect(tree.getByRole('button', { name: 'Ablage Delta', exact: true })).toBeVisible();
		await tree
			.getByRole('listitem')
			.filter({ has: page.getByRole('button', { name: 'Ablage Delta', exact: true }) })
			.locator('[draggable="true"]')
			.dragTo(tree.getByRole('button', { name: 'Offerten Gamma', exact: true }));
		await expect(page.getByText('Ordner «Ablage Delta» verschoben')).toBeVisible();
		await tree.getByRole('button', { name: 'Ablage Delta', exact: true }).click();
		await expect(page.getByRole('navigation', { name: 'Ordnerpfad' })).toContainText('Projekt Alpha');
		await expect(page.getByRole('navigation', { name: 'Ordnerpfad' })).toContainText('Offerten Gamma');
	},
);

test(
	'changes an appointment time by dragging its edge or with Alt + arrows',
	{ tag: '@calendar' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/calendar');
		const appointment = page.locator('[data-grid-column] button').first();
		const before = (await appointment.getAttribute('aria-label'))!;
		const title = before.replace(/^\S+\s/, '');
		// The block reads «08:00–08:30 Leon Brunner, Allgemeine Physiotherapie · Behandlung»; toasts name the patient.
		const who = title.split(', ')[0]!;
		const box = (await appointment.boundingBox())!;
		await appointment.hover();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
		await page.mouse.down();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height + 80, { steps: 6 });
		await page.mouse.up();
		await expect(page.getByText(`Zeit von «${who}`)).toBeVisible();
		const resized = page.getByRole('button', { name: title }).first();
		await expect(resized).not.toHaveAttribute('aria-label', before);
		const afterDrag = (await resized.getAttribute('aria-label'))!;
		await resized.focus();
		await page.keyboard.press('Alt+ArrowUp');
		await expect(page.getByRole('button', { name: title }).first()).not.toHaveAttribute('aria-label', afterDrag);
	},
);

test(
	'adds an appointment from the start page without leaving it',
	{ tag: ['@calendar', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Neuer Termin' }).click();
		const sheet = page.getByRole('dialog');
		await expect(sheet.locator('#a-date')).toBeFocused();
		await sheet.getByLabel('Titel').fill('Rückruf Versicherung');
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		await expect(sheet).toBeHidden();
		await expect(page).toHaveURL(/#\/dashboard/);
	},
);

test('issues an invoice with a QR payment part', { tag: '@finance' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/finance/invoices/new');
	await page.getByRole('combobox').first().click();
	await page.getByRole('option').nth(1).click();
	await page.getByLabel('Beschreibung').first().fill('Beratung');
	await page.getByLabel('Preis CHF').first().fill('150');
	await page.getByLabel('Preis CHF').first().blur();
	await page.getByRole('button', { name: 'Leistungszeitraum bearbeiten' }).click();
	await page.getByLabel('Leistung von').fill('2026-11-02');
	await page.getByLabel('bis', { exact: true }).fill('2026-11-20');
	await page.getByRole('button', { name: 'Rechnung stellen' }).click();
	const bill = page.getByRole('region', { name: 'QR-Rechnung' });
	await expect(bill).toBeVisible();
	await expect(page.getByText('Beratung')).toBeVisible();
	await expect(page.getByText(/Leistungszeitraum 02\.11\.2026 – 20\.11\.2026/)).toBeVisible();
	// Stille Physio has a QR-IBAN: the bill carries a 27-digit QR reference, grouped in fives.
	await expect(bill.getByText('CH44 3199 9123 0008 8901 2')).toBeVisible();
	await expect(bill.getByText(/^\d{2}( \d{5}){5}$/)).toBeVisible();

	// Issued: the PDF/A is archived and downloads as a file; it lies locked in «Rechnungen».
	await expect(page.getByText('PDF/A archiviert')).toBeVisible();
	const number = (await page.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'PDF herunterladen' }).click();
	expect((await download).suggestedFilename()).toBe(`${number}.pdf`);
	await page.goto('/#/documents');
	await page
		.getByRole('button', { name: /^Rechnungen/ })
		.first()
		.click();
	const row = page.getByRole('listitem').filter({ hasText: `Rechnung ${number}.pdf` });
	await expect(row).toContainText('Archiviert');
	// Archived: neither the buttons on the row nor its right-click menu offer to delete or rename it.
	await row.hover();
	await expect(row.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
	await row.click({ button: 'right' });
	await expect(page.getByRole('menuitem', { name: 'Herunterladen' })).toBeVisible();
	await expect(page.getByRole('menuitem', { name: 'Löschen' })).toHaveCount(0);
	await expect(page.getByRole('menuitem', { name: 'Umbenennen' })).toHaveCount(0);
});

test(
	'sends an issued invoice as a secure link that opens with the postcode',
	{ tag: ['@finance', '@mail'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/finance/invoices/new');
		await page.getByRole('combobox').first().click();
		await page.getByRole('option').nth(1).click();
		await page.getByLabel('Beschreibung').first().fill('Behandlung');
		await page.getByLabel('Preis CHF').first().fill('120');
		await page.getByLabel('Preis CHF').first().blur();
		await page.getByRole('button', { name: 'Rechnung stellen' }).click();
		await expect(page.getByText('PDF/A archiviert')).toBeVisible();
		const number = (await page.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
		await expect(page.getByText('Noch nicht per E-Mail gesendet.', { exact: false })).toBeVisible();

		// Physio handles health data: the secure link is chosen, the address comes from the contact.
		await page.getByRole('button', { name: 'Senden', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: `Rechnung ${number} senden` });
		await expect(dialog.getByRole('radio', { name: /Sicherer Link/ })).toBeChecked();
		const zip = /\((\d{4})\)/.exec(await dialog.getByText(/Postleitzahl der Rechnungsadresse/).innerText())![1];
		await dialog.getByLabel('An', { exact: true }).fill('patientin@example.ch');
		await dialog.getByRole('button', { name: 'Senden' }).click();
		await expect(page.getByText(`Rechnung ${number} an patientin@example.ch gesendet`)).toBeVisible();
		await expect(page.getByText(/an patientin@example\.ch$/)).toBeVisible();
		await expect(page.getByText(/Noch nicht geöffnet · gültig bis/)).toBeVisible();

		// The recipient's page: the wrong postcode is refused, the right one downloads the archived PDF.
		await page.getByRole('link', { name: 'Link öffnen (Demo)' }).click();
		await expect(page.getByRole('heading', { level: 1, name: `Rechnung ${number}` })).toBeVisible();
		await page.getByLabel('Postleitzahl').fill('0000');
		await page.getByRole('button', { name: 'PDF herunterladen' }).click();
		await expect(page.getByText('Die Postleitzahl stimmt nicht.')).toBeVisible();
		const postcode = page.locator('#link-postcode');
		await page
			.getByRole('button', { name: /^Sprachen/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(postcode).toHaveAccessibleDescription('The postcode does not match.');
		await expect(postcode).toHaveValue('0000');
		await page
			.getByRole('button', { name: /^Languages/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
		await expect(postcode).toHaveAccessibleDescription('Die Postleitzahl stimmt nicht.');
		const preview = page.getByRole('button', { name: 'Vorschau', exact: true });
		// Switching languages must not consume a single attempt. The last permitted one still succeeds.
		for (let attempt = 1; attempt < linkAttempts - 1; attempt++) {
			await preview.click();
			await expect(postcode).toHaveAccessibleDescription('Die Postleitzahl stimmt nicht.');
			await expect(page.getByRole('dialog')).toHaveCount(0);
		}
		await expect(postcode).toHaveAttribute('aria-invalid', 'true');
		await page.getByLabel('Postleitzahl').fill(zip);
		await preview.press('Enter');
		await expect(page.getByRole('dialog').locator('canvas')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(preview).toBeFocused();
		const download = page.waitForEvent('download');
		await page.getByRole('button', { name: 'PDF herunterladen' }).click();
		expect((await download).suggestedFilename()).toBe(`Rechnung ${number}.pdf`);
		await page.goBack();
		await expect(page.getByText(/^Geöffnet am .* \(2×\)$/)).toBeVisible();

		// In the demo the mail lands in Mail › Gesendet, without amount or service.
		await page.goto('/#/mail');
		await page.getByRole('button', { name: /^Gesendet/ }).click();
		await page.getByText(`Rechnung ${number} von`).first().click();
		await expect(page.getByText(/Postleitzahl Ihrer Rechnungsadresse/).first()).toBeVisible();
	},
);

test('sends a due reminder with its fee from the list of invoices to remind', { tag: '@finance' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/settings');
	// The reminders read as one line; «Anpassen» opens the levels and the interest as one group.
	const reminders = page.getByRole('region', { name: 'Mahnwesen' });
	await expect(reminders).toContainText('3 Stufen · je 10 Tage · ohne Gebühr · ohne Verzugszins');
	await reminders.getByRole('button', { name: 'Anpassen' }).click();
	await reminders.getByRole('group', { name: '1. Mahnung' }).getByRole('textbox', { name: 'Gebühr' }).fill('20');
	await reminders.getByRole('switch', { name: 'Verzugszins verrechnen' }).click();
	await expect(reminders.getByRole('textbox', { name: 'Zinssatz pro Jahr' })).toHaveValue('5');
	await reminders.getByRole('button', { name: 'Mahnwesen speichern' }).click();
	await expect(page.getByText('Mahnwesen gespeichert')).toBeVisible();
	await expect(reminders).toContainText('Gebühren CHF 20.00 · CHF 0.00 · CHF 0.00 · Verzugszins 5 %');

	await page.goto('/#/finance');
	await expect(page.getByText(/zur Mahnung fällig\./)).toBeVisible();
	await page.getByRole('button', { name: 'Anzeigen' }).click();
	const first = page.getByRole('table').getByRole('link').first();
	const number = (await first.innerText()).trim();
	await first.click();
	const remind = page.getByRole('button', { name: /^\d\. Mahnung senden$/ });
	const level = (await remind.innerText()).trim()[0];
	await remind.click();
	const dialog = page.getByRole('dialog', { name: `${level}. Mahnung zu ${number}` });
	if (level === '1') await expect(dialog.getByText(/Mahngebühr CHF.20\.00/)).toBeVisible();
	await dialog.getByRole('radio', { name: /PDF im Anhang/ }).check();
	await dialog.getByLabel('An', { exact: true }).fill('kunde@example.ch');
	await dialog.getByRole('button', { name: 'Mahnung senden' }).click();
	await expect(page.getByText(`${level}. Mahnung zu ${number} an kunde@example.ch gesendet`)).toBeVisible();
	await expect(page.getByText(`${level}. Mahnung:`)).toBeVisible();
	// Sent: the next level waits for this reminder's own deadline.
	await expect(page.getByRole('button', { name: /^\d\. Mahnung senden$/ })).toHaveCount(0);
	await expect(page.getByText(new RegExp(`^${Number(level) + 1}\\. Mahnung ab `))).toBeVisible();
});

test(
	'imports a camt.054, books by QR reference and assigns the rest by hand',
	{ tag: '@finance' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/finance/invoices/new');
		await page.getByRole('combobox').first().click();
		await page.getByRole('option').nth(1).click();
		await page.getByLabel('Beschreibung').first().fill('Therapie');
		await page.getByLabel('Preis CHF').first().fill('500');
		await page.getByLabel('Preis CHF').first().blur();
		await page.getByRole('button', { name: 'Rechnung stellen' }).click();
		await expect(page.getByText('PDF/A archiviert')).toBeVisible();
		const number = (await page.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
		const invoiceUrl = page.url();
		const fixture = readFileSync(
			new URL('../../../../packages/domain/test/fixtures/camt054.xml', import.meta.url),
			'utf8',
		);
		const content = fixture
			.replace('00 00000 00000 00000 02026 00427', qrReference(number))
			.replace('129.70', '100.00')
			.replace('RF61 2026 0043', 'RF71 9999 0001');
		const file = { name: 'camt054-test.xml', mimeType: 'application/xml', buffer: Buffer.from(content) };

		await page.goto('/#/finance/payments');
		await page.getByLabel('Datei wählen').setInputFiles(file);
		await expect(page.getByText('camt054-test.xml: 3 Gutschriften, 1 verbucht, 0 schon bekannt.')).toBeVisible();
		const open = page.getByRole('list', { name: 'Zuzuordnende Gutschriften' });
		await expect(open.getByRole('listitem')).toHaveCount(2);
		const bruno = open.getByRole('listitem').filter({ hasText: 'Bruno Häfliger & Co' });
		await bruno.getByRole('combobox', { name: 'Andere Rechnung …' }).click();
		await page.getByRole('option', { name: new RegExp(`^${number} · `) }).click();
		await expect(page.getByText('Zahlung über CHF 280.45 verbucht', { exact: false })).toBeVisible();
		await expect(open.getByRole('listitem')).toHaveCount(1);
		await open.getByRole('button', { name: 'Ignorieren' }).click();
		await expect(page.getByText('Alle Gutschriften sind zugeordnet.')).toBeVisible();

		// The same file again books nothing.
		await page.getByLabel('Datei wählen').setInputFiles(file);
		await expect(page.getByText('camt054-test.xml wurde schon importiert.', { exact: false })).toBeVisible();

		await page.goto(invoiceUrl);
		await expect(page.getByRole('listitem').filter({ hasText: /^05\.12\.2026/ })).toHaveCount(2);
	},
);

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
	'a seven-day newsletter link cannot create a contact after expiry',
	{ tag: ['@mail', '@contacts'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/mail');
		await page.getByRole('button', { name: 'Anmeldeformular erstellen' }).click();
		const dialog = page.getByRole('dialog', { name: 'Anmeldeformular' });
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(dialog).toBeHidden();
		const url = await page.locator('a[href*="/newsletter/"]').first().getAttribute('href');
		await page.goto(url!);
		await page.getByLabel('Vorname').fill('Melanie');
		await page.getByLabel('Nachname').fill('Musterablauf');
		await page.getByRole('textbox', { name: 'E-Mail' }).fill('ablauf-newsletter@example.invalid');
		await page.getByRole('checkbox').check();
		await page.getByRole('button', { name: 'Anmelden' }).click();
		const confirm = page.getByRole('link', { name: /Bestätigungslink öffnen/ });
		await expect(confirm).toBeVisible();
		const now = await page.evaluate(() => Date.now());
		await page.clock.setFixedTime(new Date(now + 7 * 86_400_000));
		await page.setViewportSize({ width: 320, height: 780 });
		await confirm.click();
		await expect(page.getByRole('heading', { name: 'Bestätigungslink nicht mehr gültig' })).toBeVisible();
		await expect(page.getByText(/über das Formular erneut an/)).toBeVisible();
		await expect(page.getByRole('main')).not.toContainText('ablauf-newsletter');
		await page
			.getByRole('button', { name: /^Sprachen/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(page.getByRole('status')).toContainText('This link has expired or was used already.');
		await page
			.getByRole('button', { name: /^Languages/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
		await expect(page.getByRole('status')).toContainText('Dieser Link ist abgelaufen');
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/#/contacts');
		await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Musterablauf');
		await expect(page.getByRole('link', { name: 'Melanie Musterablauf' })).toHaveCount(0);
		await page.goto('/#/unsubscribe/unknown');
		await expect(page.getByRole('alert')).toContainText('Abmeldelink nicht verfügbar');
		await expect(page.getByRole('alert')).toContainText('neuesten Newsletter');
		await expect(page.getByRole('button', { name: 'Abmelden', exact: true })).toHaveCount(0);
		await page.goto('/#/newsletter/unknown');
		await expect(page.getByRole('alert')).toContainText('Dieses Anmeldeformular gibt es nicht mehr.');
		await page
			.getByRole('button', { name: /^Sprachen/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(page.getByRole('alert')).toContainText('This sign-up form no longer exists.');
	},
);

test(
	'signs up for the newsletter with double opt-in, sends a campaign with a second approver and unsubscribes',
	{ tag: ['@mail', '@contacts'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/mail');
		await page.getByRole('button', { name: 'Anmeldeformular erstellen' }).click();
		const dialog = page.getByRole('dialog', { name: 'Anmeldeformular' });
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByRole('img', { name: 'QR-Code für «Unser Newsletter»' })).toBeVisible();
		const link = await page.getByRole('link', { name: /#\/newsletter\// }).getAttribute('href');

		// The public page: nothing happens without the consent box, then the confirmation link (shown in the demo).
		await page.goto(link!);
		await expect(page.getByRole('heading', { name: 'Unser Newsletter' })).toBeVisible();
		await page.getByLabel('Vorname').fill('Mia');
		await page.getByLabel('Nachname').fill('Sommer');
		const email = 'mia.sommer.therapiedokumentation@regionale-gesundheitsorganisation.example';
		await page.getByRole('textbox', { name: 'E-Mail' }).fill(email);
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page.getByText('Bitte bestätigen Sie die Einwilligung.')).toBeVisible();
		await page
			.getByRole('button', { name: /^Sprachen/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(page.getByRole('checkbox')).toHaveAccessibleDescription('Please confirm your consent.');
		await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toHaveValue(email);
		await page
			.getByRole('button', { name: /^Languages/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
		await expect(page.getByRole('checkbox')).toHaveAccessibleDescription('Bitte bestätigen Sie die Einwilligung.');
		await page.getByRole('checkbox').press('Space');
		await expect(page.getByText('Bitte bestätigen Sie die Einwilligung.')).toHaveCount(0);
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page.getByRole('heading', { name: 'Bitte bestätigen Sie die Mail' })).toBeVisible();
		const previousSize = page.viewportSize()!;
		await page.setViewportSize({ width: 320, height: 800 });
		const completeAddressFits = await page.getByText(email, { exact: false }).evaluate((description) => {
			const text = document.createRange();
			text.selectNodeContents(description);
			const card = description.closest('[data-slot="card"]')!.getBoundingClientRect();
			return [...text.getClientRects()].every((line) => line.left >= card.left && line.right <= card.right);
		});
		expect(completeAddressFits).toBe(true);
		await page.setViewportSize(previousSize);
		await page.getByRole('link', { name: /Bestätigungslink öffnen/ }).click();
		await expect(page.getByText(/Danke! Sie erhalten ab jetzt den Newsletter von Stille Physio/)).toBeVisible();

		await expect(page.getByRole('heading', { name: 'Anmeldung bestätigt' })).toBeVisible();
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Bestätigungslink nicht mehr gültig' })).toBeVisible();
		await expect(page.getByText(/ist nichts weiter nötig/)).toBeVisible();
		await page.goto('/#/contacts');
		await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Mia Sommer');
		await page.getByRole('link', { name: 'Mia Sommer' }).first().click();
		const card = page
			.getByRole('region', { name: 'Newsletter' })
			.or(page.locator('section').filter({ hasText: /^Newsletter/ }));
		await expect(card.getByText('Angemeldet').first()).toBeVisible();
		await expect(card.getByText(/Anmeldeformular \(bestätigt\)/)).toBeVisible();

		await selectNewsletterAddress(page, email, 'mia.sommer.work@example.ch');

		// A campaign to the «Newsletter» tag: its sender may not approve it alone.
		await page.goto('/#/mail/campaigns');
		await page.getByText('Rückenkurs Frühling').first().click();
		await expect(page.getByTestId('health-notice')).toBeVisible();
		await page.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
		await expect(page.getByText('Wartet auf Freigabe')).toBeVisible();
		await page.getByRole('button', { name: 'Freigeben' }).click();
		await expect(page.getByText('Eine zweite Person muss die Kampagne freigeben.')).toBeVisible();
		const campaignUrl = page.url();

		await switchAccount(page, 'nicole.weber@stille.ch');
		await page.goto(campaignUrl);
		await page.getByRole('button', { name: 'Freigeben' }).click();
		await expect(page.getByText('Kampagne freigegeben')).toBeVisible();
		await page.getByRole('tab', { name: /Prüfung/ }).click();
		const sendNow = page.getByRole('button', { name: /^Jetzt an \d+ senden$/ });
		const count = Number(/\d+/.exec((await sendNow.innerText()) ?? '')![0]);
		expect(count).toBeGreaterThan(0);
		await sendNow.click();
		await expect(page.getByText('Kampagne geht jetzt raus')).toBeVisible();
		await page.getByRole('tab', { name: 'Ergebnisse' }).click();
		await expect(page.getByText('CLinks zählt keine Öffnungen und Klicks', { exact: false })).toBeVisible();

		// The recipient's unsubscribe page: opening it changes nothing, the button does.
		await page.getByRole('link', { name: /Abmeldeseite ansehen/ }).click();
		await expect(page.getByRole('heading', { name: 'Newsletter von Stille Physio abbestellen' })).toBeVisible();
		await page.getByRole('button', { name: 'Abmelden' }).click();
		await expect(page.getByRole('heading', { name: 'Sie sind abgemeldet' })).toBeVisible();
		await page.getByLabel(/Möchten Sie uns sagen, warum/).fill('Zu viele Mails');
		await page.getByRole('button', { name: 'Senden' }).click();
		await expect(page.getByText('Danke für Ihre Rückmeldung.')).toBeVisible();
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Sie sind abgemeldet' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Abmelden', exact: true })).toHaveCount(0);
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
	'offers the calendar basics in every calendar view: hidden weekdays per view and the small calendar',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/mail');
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		const strip = page.getByRole('group', { name: 'Woche' }).first();
		await expect(strip.getByRole('button')).toHaveCount(7);
		// The planning keeps its tools in one line: the weekdays wait in «⋯».
		await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
		await page.getByRole('menuitemcheckbox', { name: 'Sonntag' }).click();
		await page.keyboard.press('Escape');
		await expect(strip.getByRole('button')).toHaveCount(6);
		await expect(page.getByRole('button', { name: 'So ausgeblendet' })).toBeVisible();

		// The calendar keeps its own days.
		await page.goto('/#/calendar?view=week');
		await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
		await expect(page.getByRole('button', { name: /ausgeblendet/ })).toHaveCount(0);

		// The staff page has the small calendar now too.
		await page.goto('/#/spitex');
		await page
			.getByRole('link', { name: /Daniel Moser/ })
			.first()
			.click();
		await expect(page.getByRole('heading', { name: /^KW \d+ · / })).toBeVisible();
		await page.getByRole('button', { name: 'Weiter', exact: true }).click();
		await page.getByRole('button', { name: 'Heute', exact: true }).click();
		await expect(page.getByRole('heading', { name: /^KW \d+ · / })).toBeVisible();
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
									rect.left >= bounds.left && rect.right <= bounds.right && button.scrollWidth <= button.clientWidth + 1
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

test('hides areas the role does not allow', { tag: ['@auth', '@shell'] }, async ({ page }) => {
	await signIn(page, 'jonas.keller@stille.ch');
	await expect(
		page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Aufgaben' }),
	).toHaveCount(0);
	await page.goto('/#/planner');
	await expect(page.getByText('Kein Zugriff')).toBeVisible();
});

test(
	'shows the offline banner when the connection is simulated away',
	{ tag: ['@sync', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		await page.evaluate(() =>
			localStorage.setItem(
				'clinks.workspace.network',
				JSON.stringify({ minLatency: 0, maxLatency: 0, failureRate: 0, simulateOffline: true }),
			),
		);
		await page.reload();
		await expect(page.getByRole('alert').filter({ hasText: 'Keine Verbindung' })).toBeVisible();
	},
);

test(
	'switches the interface to English from a menu with flags, also in the app',
	{ tag: ['@shell', '@settings'] },
	async ({ page }) => {
		await page.goto('/#/login');
		await page.getByRole('button', { name: /^Sprachen/ }).click();
		// A menu, not a switch, so more languages fit; each with its flag and its own name.
		const english = page.getByRole('menuitemradio', { name: 'English' });
		await expect(page.getByRole('menuitemradio')).toHaveCount(2);
		await expect(english.locator('svg')).toHaveCount(1);
		await english.click();
		await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
		await expect(page.getByRole('menu')).toBeHidden();

		await page.goto('/#/login');
		await page.getByRole('button', { name: /^Languages/ }).click();
		await page.getByRole('menuitemradio', { name: 'Deutsch (Schweiz)' }).click();
		await signIn(page);
		await page.getByRole('complementary').getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(page.getByRole('link', { name: 'Contacts' }).first()).toBeVisible();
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

test('connects an own Infomaniak bucket per tenant', { tag: ['@documents', '@settings'] }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/settings/storage');
	await expect(page.getByRole('heading', { level: 1, name: 'Dokumentenspeicher' })).toBeVisible();
	// The CLinks storage is the recommended default; an own bucket opens on request.
	await expect(page.getByRole('radio', { name: /^CLinks-Speicher \(empfohlen\)/ })).toBeChecked();
	await expect(page.getByRole('radio', { name: 'Infomaniak Object Storage' })).toBeHidden();
	await page.locator('summary', { hasText: 'Eigenen Speicher verbinden' }).click();
	await page.getByRole('radio', { name: 'Infomaniak Object Storage' }).check();
	await expect(page.getByRole('radio', { name: /^CLinks-Speicher/ })).not.toBeChecked();
	await page.getByRole('button', { name: 'Speichern' }).click();
	await expect(page.getByRole('textbox', { name: 'Bucket' })).toBeFocused();
	await waitForToastGone(page, 'Bitte überprüfe die eingegebenen Daten.');
	await page.getByRole('textbox', { name: 'Bucket' }).fill('stille-physio-docs');
	await page.getByLabel('Access Key ID').fill('EC2ACCESS');
	await page.getByLabel('Secret Access Key').fill('top-secret-9876');
	await page.getByRole('button', { name: 'Speichern' }).click();
	await expect(page.getByText('Speicher-Einstellungen gespeichert.')).toBeVisible();
	await expect(page.getByText('Gespeichert (endet auf 9876)')).toBeVisible();
	await expect(page.getByLabel('Secret Access Key')).toHaveValue('');
	await waitForToastGone(page, 'Speicher-Einstellungen gespeichert.');
	await page.getByRole('button', { name: 'Verbindung testen' }).click();
	await expect(page.getByText('Verbindung zum Bucket funktioniert.')).toBeVisible();
});

test(
	'resizes both planning panes and reclaims calendar space when open visits are collapsed',
	{ tag: '@spitex' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1588, height: 940 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');

		const openGrid = page.getByRole('grid', { name: /Offene Einsätze/ });
		await expect(openGrid).toBeVisible();

		const side = page.getByLabel('Breite der Hauptnavigation', { exact: true });
		const panel = page.getByLabel('Breite der offenen Einsätze anpassen', { exact: true });
		// The 24-hour track can scroll independently of the pane, which opens at 06:00.
		const firstX = () => openGrid.evaluate((el) => el.closest('[data-zoom]')!.getBoundingClientRect().left);
		const startingX = await firstX();
		await side.press('ArrowRight');
		await expect.poll(firstX).toBeGreaterThan(startingX);
		const afterSidebar = await firstX();
		const handle = (await panel.boundingBox())!;
		const x = handle.x + handle.width / 2;
		const y = Math.max(handle.y, 0) + 80;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + 64, y, { steps: 8 });
		await page.mouse.up();
		await expect.poll(firstX).toBeGreaterThan(afterSidebar + 45);
		const expandedX = await firstX();

		const hide = page.getByRole('button', { name: 'Offene Einsätze ausblenden' });
		await page.mouse.move(0, 0);
		await expect(hide).toHaveCSS('opacity', '0');
		await hide.hover();
		await expect(hide).toHaveCSS('opacity', '1');
		await hide.click();
		await expect(panel).toBeHidden();
		await expect.poll(firstX).toBeLessThan(expandedX - 180);
		await page.reload();
		const show = page.getByRole('button', { name: 'Offene Einsätze einblenden' });
		await expect(show).toHaveAttribute('aria-expanded', 'false');
		await show.focus();
		await show.press('Enter');
		await expect(hide).toHaveAttribute('aria-expanded', 'true');
		await expect.poll(firstX).toBeCloseTo(expandedX, 0);
	},
);

test(
	'lays the Spitex plan out compactly: people in rows with their load, the week in one strip',
	{ tag: '@spitex' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1588, height: 940 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');

		// The plan is the calendar's team view, with the week's release and the new visit at hand.
		await expect(page).toHaveURL(/#\/calendar\?view=team/);
		await expect(page.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
		await expect(page.getByRole('button', { name: /^KW \d+ · (Freigegeben|Entwurf)$/ })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Neuer Einsatz' })).toBeVisible();

		// Time runs left to right by default; the open visits are the first row, with the automatic assignment.
		const rows = page.getByRole('grid');
		await expect(rows.first()).toHaveAccessibleName(/Offene Einsätze/);
		await expect(page.getByRole('button', { name: 'Automatisch zuweisen' })).toBeVisible();
		await expect(page.getByText(/^\d+:\d{2} \/ 8:00 h$/).first()).toBeVisible();
		await expect(page.getByText(/^Woche: \d+:\d{2} h$/).first()).toBeVisible();

		// The week strip picks the day; the open visits per day are read out.
		const days = page.getByRole('group', { name: 'Woche' }).last();
		await expect(days.getByRole('button')).toHaveCount(7);
		await expect(days.getByRole('button', { pressed: true })).toHaveCount(1);
		await days.getByRole('button').nth(1).click();
		await expect(days.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true');

		// The week's load opens beside the plan, with a total per person.
		const more = page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true });
		await more.click();
		await page.getByRole('menuitem', { name: 'Wochenauslastung' }).click();
		const load = page.getByRole('dialog', { name: /Auslastung der Woche · KW \d+/ });
		await expect(load.getByRole('columnheader', { name: 'Total' })).toBeVisible();
		// The week's total, then the workload beside it.
		await expect(load.getByRole('row', { name: /Fatma Yilmaz/ })).toContainText(/\d+:\d{2}\s*\d+ % · \d+:\d{2} h/);
		await page.keyboard.press('Escape');
		await expect(load).toBeHidden();

		// The zoom waits in «⋯»: «Vergrössern» stretches the day, «Ganzer Tag» goes back to it.
		const track = rows.nth(1);
		const width = async () => (await track.boundingBox())!.width;
		const fitted = await width();
		await more.click();
		await page.getByRole('menuitem', { name: 'Vergrössern' }).click();
		await expect.poll(width).toBeGreaterThan(fitted * 1.2);
		await page.getByRole('menuitem', { name: 'Ganzer Tag' }).click();
		await expect.poll(width).toBeCloseTo(fitted, 0);

		// The main navigation still gives the plan its room back.
		const side = page.getByLabel('Breite der Hauptnavigation', { exact: true });
		const left = () => track.evaluate((el) => el.getBoundingClientRect().left);
		const before = await left();
		await side.press('ArrowRight');
		await expect.poll(left).toBeGreaterThan(before);
	},
);

test(
	'resizes the staff column down to the avatars and the open visits’ row, with details on hover',
	{ tag: '@spitex' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		const fatma = page.getByRole('grid', { name: /Fatma Yilmaz/ });
		const staff = page.getByRole('separator', { name: 'Breite der Mitarbeitenden-Spalte anpassen' });
		const row = page.getByRole('separator', { name: 'Höhe der offenen Einsätze anpassen' });
		const height = async () => (await open.boundingBox())!.height;
		const left = async () => (await fatma.boundingBox())!.x;
		const tall = await height();
		const wide = await left();

		// Taller open row, by keyboard (the same as dragging the line).
		await row.focus();
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('ArrowDown');
		await expect.poll(height).toBeGreaterThan(tall + 30);

		// Narrower staff column: the week goes first, then all but the avatar; hovering shows the rest.
		await staff.focus();
		for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowLeft');
		await expect.poll(left).toBeLessThan(wide - 40);
		await expect(page.getByText(/^Woche: /)).toHaveCount(0);
		await page.keyboard.press('Home');
		await expect(page.getByRole('link', { name: /^Fatma Yilmaz, / })).toHaveText('FY');
		await page.getByRole('link', { name: /^Fatma Yilmaz, / }).hover();
		const tip = page.locator('[data-slot="tooltip-content"]');
		await expect(tip).toContainText('Fatma Yilmaz');
		await expect(tip).toContainText(/Tag: \d+:\d{2} \/ 8:00 h/);
		await expect(tip).toContainText(/Woche: \d+:\d{2} h/);
		await expect(page.getByRole('button', { name: 'Automatisch zuweisen' })).toBeVisible();

		// Both stay as they were left.
		const narrow = await left();
		const taller = await height();
		await page.reload();
		await expect.poll(left).toBeCloseTo(narrow, 0);
		await expect.poll(height).toBeCloseTo(taller, 0);
	},
);

test('moves Spitex visits by drag and drop along the rows and in columns', { tag: '@spitex' }, async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1370 });
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	const open = page.getByRole('grid', { name: /Offene Einsätze/ });
	const fatma = page.getByRole('grid', { name: /Fatma Yilmaz/ });
	await expect(page.getByRole('button', { name: 'Zeit von links nach rechts' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	// Along a row: back to the open visits removes the assignment.
	const visit = fatma.getByRole('button').first();
	await visit.dblclick();
	const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
	const title = (await editor.locator('#a-contact').innerText()).trim();
	const activity = await editor.getByLabel('Tätigkeit', { exact: true }).inputValue();
	// The demo visits carry an activity from the sheet's suggestions; the plan lists them by the client.
	expect(activity).not.toBe('');
	expect(activity).not.toBe(title);
	await editor.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(editor).toBeHidden();
	const waiting = open.getByRole('button', { name: new RegExp(title) });
	const listed = await waiting.count();
	await dragOnto(page, visit, open);
	await expect(waiting).toHaveCount(listed + 1);

	// In columns (kept in the link), from the list of open visits, by its handle, onto a person.
	await page.getByRole('button', { name: 'Zeit von oben nach unten' }).click();
	await expect(page).toHaveURL(/axis=vertical/);
	const daniel = page.getByRole('grid', { name: /Daniel Moser/ });
	const planned = daniel.getByRole('button', { name: new RegExp(title) });
	const before = await planned.count();
	await dragOnto(page, page.getByTitle(`Ziehen, um «${title}» zuzuweisen`).first(), daniel, { x: 0.5, y: 0.75 });
	await expect(planned).toHaveCount(before + 1);
	await expect(waiting).toHaveCount(listed);
	await planned.first().dblclick();
	await expect(editor.getByLabel('Tätigkeit', { exact: true })).toHaveValue(activity);
	await expect(editor.locator('#a-assignee')).toContainText('Daniel Moser');
});

test(
	'shows an info card when hovering an appointment and hides it on Escape',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=week');
		const appointment = page.getByRole('grid').first().getByRole('button').first();
		// The entry shows its start and title only; the end and the rest are in the card.
		await expect(appointment).toHaveText(/^\s*\d{2}:\d{2}\s+\S/);
		await expect(appointment).not.toContainText('–');
		await appointment.hover();
		const card = page.getByRole('tooltip');
		await expect(card).toBeVisible();
		await expect(card.getByRole('term')).toContainText(['Art', 'Zuständig']);
		await expect(card).toContainText('Doppelklick öffnet den Termin.');
		await expect(card.getByRole('link', { name: /in Google Maps öffnen/ })).toHaveAttribute('target', '_blank');
		// Described by the card while it is open, but the button keeps its own role: a double click opens the appointment.
		await expect(appointment).toHaveAttribute('aria-describedby', /^peek-/);
		expect(await appointment.getAttribute('aria-expanded')).toBeNull();
		await page.keyboard.press('Escape');
		await expect(card).toBeHidden();
	},
);

test('opens appointments in a dialog on a double click', { tag: '@calendar' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=week');
	const first = page.getByRole('grid').first().getByRole('button').first();
	const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
	// One click only marks the appointment; a double click opens it in a dialog over the calendar.
	await first.click();
	await expect(first).toHaveAttribute('aria-current', 'true');
	await expect(dialog).toBeHidden();
	await first.dblclick();
	await expect(dialog.getByLabel('Datum', { exact: true })).toBeFocused();
	const title = await dialog.getByLabel('Titel').inputValue();
	// Unsaved edits are not dropped silently when closing.
	await dialog.getByLabel('Titel').fill('Geändert');
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Verwerfen' }).click();
	await expect(dialog).toBeHidden();
	// The opened appointment stays marked, and focus returns to it.
	await expect(first).toHaveAttribute('aria-current', 'true');
	await first.dblclick();
	await expect(dialog.getByLabel('Titel')).toHaveValue(title);
	await dialog.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(dialog).toBeHidden();
	// The keyboard has no double click: Enter opens the focused appointment, Escape clears the mark.
	const second = page.getByRole('grid').nth(1).getByRole('button').first();
	await second.focus();
	await page.keyboard.press('Enter');
	await expect(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Schliessen' }).first().click();
	await expect(dialog).toBeHidden();
	await second.focus();
	await page.keyboard.press('Escape');
	await expect(second).not.toHaveAttribute('aria-current');
});

test(
	'scales the time axis with Ctrl and the mouse wheel, keeping the time under the pointer',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=week');
		const track = page.getByRole('grid').first();
		const height = async () => (await track.boundingBox())!.height;
		const fitted = await height();
		const box = (await track.boundingBox())!;
		const pointer = { x: box.x + box.width / 2, y: box.y + box.height * 0.6 };
		/** The time under the pointer, as a share of the day. */
		const share = async () => {
			const now = (await track.boundingBox())!;
			return (pointer.y - now.y) / now.height;
		};
		const before = await share();
		// A plain wheel scrolls; with Ctrl it stretches the axis instead of zooming the page.
		await page.mouse.move(pointer.x, pointer.y);
		await page.keyboard.down('Control');
		await page.mouse.wheel(0, -300);
		await page.keyboard.up('Control');
		await expect.poll(height).toBeGreaterThan(fitted * 1.8);
		await expect.poll(share).toBeCloseTo(before, 1);
		expect(await page.evaluate(() => devicePixelRatio)).toBe(1);
		// The day headers stay in view while the stretched day scrolls.
		await page.mouse.wheel(0, 400);
		await expect(page.locator('[data-grid-head]').first()).toBeInViewport();
		// The zoom stays after a reload; the density sets fixed levels again: «Standard» the whole day, «Komfort» more.
		await page.reload();
		await expect.poll(height).toBeGreaterThan(fitted * 1.8);
		const density = page.getByRole('group', { name: 'Dichte' });
		await density.getByRole('button', { name: 'Standard' }).click();
		await expect.poll(height).toBeCloseTo(fitted, 0);
		await density.getByRole('button', { name: 'Komfort' }).click();
		await expect.poll(height).toBeCloseTo(fitted * 1.75, 0);
	},
);

test(
	'edits an existing task in the planner and restores its chosen window placement',
	{ tag: '@planner' },
	async ({ page }, testInfo) => {
		await signIn(page);
		const deepLink = await page.locator('a[href*="/planner/"]').first().getAttribute('href');
		await page.goto('/#/calendar?view=board&types=tasks');
		const row = page.getByRole('region', { name: 'Zu erledigen' }).getByRole('listitem').first().getByRole('button');
		const title = (await row.locator('.line-clamp-2').innerText()).trim();
		await row.click();
		const dialog = page.getByRole('dialog', { name: 'Details' });
		await expect(dialog.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
		// The window does not block the page: the list behind it stays usable.
		await expect(dialog).toHaveAttribute('aria-modal', 'false');
		await expect(page.locator('[data-slot=dialog-overlay]')).toHaveCount(0);
		const save = dialog.getByRole('button', { name: 'Speichern' });
		await expect(save).toBeDisabled();
		await dialog.getByLabel('Beschreibung').fill('Mehr Platz für die Details.');
		await save.click();
		await expect(page.getByText('Aufgabe gespeichert', { exact: true })).toBeVisible();
		await expect(save).toBeDisabled();
		const move = dialog.getByRole('button', { name: /Fenster verschieben/ });
		const left = () => dialog.evaluate((element: HTMLElement) => element.offsetLeft);
		const originalLeft = await left();
		const handle = (await move.boundingBox())!;
		await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
		await page.mouse.down();
		await page.mouse.move(handle.x + handle.width / 2 - 55, handle.y + handle.height / 2 + 12, { steps: 6 });
		await page.mouse.up();
		await expect.poll(left).toBeLessThan(originalLeft - 40);
		await page.screenshot({ path: testInfo.outputPath('planner-floating-desktop.png'), animations: 'disabled' });
		const movedLeft = await left();
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await row.click();
		await expect.poll(left).toBe(movedLeft);
		await dialog.getByRole('button', { name: 'Rechts andocken' }).click();
		const viewport = page.viewportSize()!;
		await expect
			.poll(async () => {
				const bounds = (await dialog.boundingBox())!;
				return bounds.x + bounds.width;
			})
			.toBeCloseTo(viewport.width, 0);
		// Docked, the width is dragged at the left edge (here with the keyboard) and the list makes room.
		const edge = page.getByRole('separator', { name: 'Breite des Aufgabenfensters' });
		const width = async () => (await dialog.boundingBox())!.width;
		const docked = await width();
		await edge.focus();
		await page.keyboard.press('ArrowRight');
		await expect.poll(width).toBe(docked - 16);
		await page.setViewportSize({ ...viewport, width: 1100 });
		await expect.poll(width).toBe(460);
		await page.setViewportSize(viewport);
		await expect.poll(width).toBe(docked - 16);
		// Another task opens in the same window while it stays docked.
		const other = page.getByRole('region', { name: 'Zu erledigen' }).getByRole('listitem').nth(1).getByRole('button');
		const otherTitle = (await other.locator('.line-clamp-2').innerText()).trim();
		await other.click();
		await expect(dialog.getByRole('heading', { name: otherTitle, exact: true }).first()).toBeVisible();
		await row.click();
		await expect(dialog.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
		await page.screenshot({ path: testInfo.outputPath('planner-docked-desktop.png') });
		await page.reload();
		await row.click();
		await expect(dialog.getByRole('button', { name: 'Frei platzieren' })).toBeVisible();
		await expect(dialog.getByLabel('Beschreibung')).toHaveValue('Mehr Platz für die Details.');
		await dialog.getByRole('button', { name: 'Frei platzieren' }).click();
		await expect.poll(left).toBe(movedLeft);
		const grip = (await move.boundingBox())!;
		await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
		await page.mouse.down();
		await page.mouse.move(viewport.width - 4, grip.y + grip.height / 2, { steps: 8 });
		await page.mouse.up();
		await expect(dialog.getByRole('button', { name: 'Frei platzieren' })).toBeVisible();
		await page.setViewportSize({ width: 390, height: 844 });
		await expect.poll(async () => (await dialog.boundingBox())!.width).toBeLessThanOrEqual(390);
		await expect(
			page
				.getByRole('region', { name: 'Zu erledigen', includeHidden: true })
				.first()
				.locator('xpath=ancestor::div[contains(@style, "padding-inline-end")][1]'),
		).toHaveCSS('padding-inline-end', '0px');
		await page.screenshot({ path: testInfo.outputPath('planner-phone.png') });
		await dialog.getByLabel('Beschreibung').fill('Noch offen');
		await page.keyboard.press('Escape');
		const confirmation = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
		await confirmation.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(dialog.getByLabel('Beschreibung')).toHaveValue('Noch offen');
		await page.keyboard.press('Escape');
		await confirmation.getByRole('button', { name: 'Verwerfen', exact: true }).click();
		await expect(dialog).toHaveCount(0);
		await page.goto('/#/planner?task=' + deepLink!.split('/').pop());
		await expect(page).toHaveURL(/#\/planner\/[0-9a-f-]+$/);
		await expect(page.getByLabel('Beschreibung')).toBeVisible();
	},
);

test('uses the drop time for an open visit even outside its arrival window', { tag: '@spitex' }, async ({ page }) => {
	await page.setViewportSize({ width: 1600, height: 900 });
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	const person = page.getByRole('grid', { name: /Besi Morina/ });
	const visit = page.getByRole('grid', { name: /Offene Einsätze/ }).getByRole('button', { name: /Simon Lüthi/ });
	// «08:00–08:30 Laura Egli, Grundpflege · Morgenpflege»: the client's name comes first.
	const title = (await visit.getAttribute('aria-label'))!.replace(/^\S+ /, '').split(', ')[0]!;
	const band = page.locator('[data-arrival-window]');
	await expect(band).toHaveCount(0);
	// Pointing at an open visit in the list or in the plan marks its window in every row of that day.
	const item = page.getByRole('listitem').filter({ hasText: title }).first();
	await item.hover();
	await expect(band.first()).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(band).toHaveCount(0);
	await visit.hover();
	await expect(band.first()).toBeVisible();
	await expect(page.locator('[data-arrival-label]').first()).toContainText(/Ankunft \d\d:\d\d–\d\d:\d\d/);
	await page.mouse.move(0, 0);
	await expect(band).toHaveCount(0);
	// Move to a free afternoon slot outside the preferred window.
	const row = (await person.boundingBox())!;
	const from = (await visit.boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 5 });
	await page.mouse.move(row.x + row.width * 0.65, row.y + row.height / 2, {
		steps: 10,
	});
	await expect(band.first()).toBeVisible();
	const preview = person.locator('[data-drop-preview]');
	await page.mouse.move(row.x + row.width * 0.65, row.y + row.height / 2 + 1);
	const feedback = person.locator('[data-tour-preview]');
	await expect(feedback).toContainText(title);
	await expect(feedback).toContainText('Besi Morina');
	await expect(feedback).toContainText('ausserhalb');
	await expect(feedback).toBeInViewport({ ratio: 1 });
	// A sticky label can cover an otherwise visible, in-viewport preview.
	const bubble = (await feedback.boundingBox())!;
	expect(bubble.x + bubble.width).toBeGreaterThan(row.x + row.width * 0.65);
	expect(bubble.y + bubble.height).toBeLessThan(row.y + row.height / 2);
	const [time] = /\d\d:\d\d/.exec((await preview.textContent())!)!;
	const window = await page.locator('[data-arrival-label]').first().textContent();
	expect(window).not.toContain('–' + time);
	expect(time).toMatch(/^15:(35|40)$/);
	await page.mouse.up();
	await expect(person.getByRole('button').filter({ hasText: title })).toContainText(`${time} ${title}`);
});

test('hides staff in the Spitex plan and opens a staff member’s page', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	await expect(page.getByRole('grid', { name: /Daniel Moser/ })).toBeVisible();
	await page.getByRole('button', { name: /^Mitarbeitende/ }).click();
	await page.getByRole('menuitemcheckbox', { name: 'Daniel Moser' }).click();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('grid', { name: /Daniel Moser/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Mitarbeitende/ })).toContainText('4 von 5');
	// The name in a column header leads to the person's page, and back.
	await page.getByRole('grid').first().locator('..').getByRole('link', { name: 'Fatma Yilmaz' }).first().click();
	await expect(page.getByRole('heading', { level: 1, name: 'Fatma Yilmaz' })).toBeVisible();
	await expect(page.getByText('Auslastung')).toBeVisible();
	await page.getByRole('link', { name: 'Zurück' }).click();
	await expect(page).toHaveURL(/#\/calendar\?view=team$/);
});

test('switches the Spitex client list between table and cards', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/clients');
	await expect(page.getByRole('table')).toBeVisible();
	await page.getByRole('button', { name: 'Karten' }).click();
	await expect(page).toHaveURL(/view=cards/);
	await expect(page.getByRole('table')).toHaveCount(0);
	const card = page.getByRole('main').getByRole('listitem').first().getByRole('link');
	await expect(card).toContainText('Letzte 7 Tage');
	await page.reload();
	await expect(page.getByRole('button', { name: 'Karten' })).toHaveAttribute('aria-pressed', 'true');
	await card.click();
	await expect(page).toHaveURL(/#\/spitex\/clients\/[0-9a-f-]+/);
});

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
	'chooses a comment mention at the caret with the keyboard',
	{ tag: ['@contacts', '@collab'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts');
		await page
			.getByRole('link')
			.filter({ hasText: /Baumann/ })
			.first()
			.click();
		const comment = page.getByRole('textbox', { name: 'Neuer Kommentar' });
		await comment.fill(' links');
		await comment.press('Home');
		await comment.pressSequentially('@');
		const suggestion = page.getByRole('list', { name: 'Person erwähnen' }).getByRole('button').first();
		await expect(suggestion).toBeVisible();
		const name = await suggestion.getAttribute('aria-label');
		await comment.press('Tab');
		await expect(suggestion).toBeFocused();
		await suggestion.press('Enter');
		await expect(comment).toBeFocused();
		await expect(comment).toHaveValue('@' + name + '  links');
		await expect(suggestion).toHaveCount(0);
	},
);

test(
	'gives contacts fixed roles that follow the booked modules: a Physio patient stays in Physio',
	{ tag: ['@contacts', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		// Stille Physio: Physio is booked, Spitex is not.
		await page.goto('/#/contacts');
		await page.getByRole('button', { name: 'Neuer Kontakt' }).first().click();
		const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
		await addContactField(page, 'Rollen');
		const roles = form.getByRole('group', { name: 'Rollen' });
		await expect(roles.getByRole('switch', { name: 'Patient:in' })).toBeVisible();
		await expect(roles.getByRole('switch', { name: 'Klient:in' })).toHaveCount(0);
		await form.getByLabel('Vorname').fill('Rita');
		await form.getByLabel('Nachname').fill('Rollentest');
		await roles.getByRole('switch', { name: 'Patient:in' }).click();
		await form.getByRole('button', { name: 'Speichern' }).click();
		await expect(form).toBeHidden();
		await expect(page).toHaveURL(/#\/contacts\/[0-9a-f-]+$/);

		// The role puts her on the patient list and shows on her page; the list filters by role.
		await page.goto('/#/physio');
		await expect(page.getByRole('heading', { name: 'Patient:innen', exact: true })).toBeVisible();
		await expect(page.getByText('Rita Rollentest').first()).toBeVisible();
		await page.goto('/#/contacts?role=patient');
		await expect(page.getByRole('link').filter({ hasText: 'Rita Rollentest' })).toHaveCount(1);
		await page.getByRole('link').filter({ hasText: 'Rita Rollentest' }).first().click();
		await expect(page.getByText('Patient:in', { exact: true }).first()).toBeVisible();

		// Spitex: neither the Physio role nor its filter exists there, and Spitex has its own clients.
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page).toHaveURL(/#\/dashboard$/);
		await expect(page.getByRole('button', { name: 'Arbeitsbereich' })).toContainText('Stille Spitex Seeland');
		await page.goto('/#/contacts');
		await page.getByRole('button', { name: /^Filter/ }).click();
		await page.getByRole('combobox', { name: 'Rollen' }).click();
		await expect(page.getByRole('option', { name: 'Klient:in' })).toBeVisible();
		await expect(page.getByRole('option', { name: 'Patient:in' })).toHaveCount(0);
	},
);

test(
	'picks contact labels from a managed catalog, bound to roles, and filters the list by them',
	{ tag: '@contacts' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();

		// Settings › Merkmale: the Spitex suggestions are there; a region is added.
		await page.goto('/#/settings/labels');
		const region = page.getByRole('region', { name: 'Region', exact: true });
		await expect(page.getByRole('region', { name: 'KLV-Leistungsgruppen' })).toBeVisible();
		await region.getByRole('textbox', { name: 'Neuer Wert in «Region»' }).fill('Ins');
		await region.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		// Values read as text and edit in place; the grip orders them.
		await expect(region.getByRole('listitem').last()).toContainText('Ins');
		await expect(region.getByRole('textbox', { name: 'Name des Werts' })).toHaveCount(0);
		await expect(region.getByRole('button', { name: '«Ins» verschieben' })).toBeVisible();

		// A new client: the client groups only show once the role is switched on; nothing is typed.
		await page.goto('/#/contacts');
		await page.getByRole('button', { name: 'Neuer Kontakt' }).first().click();
		const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
		await form.getByLabel('Vorname').fill('Lena');
		await form.getByLabel('Nachname').fill('Merkmal');
		await expect(form.getByRole('combobox', { name: 'Zuweisung durch' })).toHaveCount(0);
		await addContactField(page, 'Merkmale');
		await form.getByRole('combobox', { name: 'Region' }).click();
		await page.getByRole('option', { name: 'Ins' }).click();
		await addContactField(page, 'Rollen');
		await form.getByRole('group', { name: 'Rollen' }).getByRole('switch', { name: 'Klient:in' }).click();
		await form.getByRole('combobox', { name: 'Zuweisung durch' }).click();
		await page.getByRole('option', { name: 'Spital' }).click();
		await form.getByRole('button', { name: 'C Grundpflege' }).click();
		await form.getByRole('button', { name: 'Speichern' }).click();
		await expect(form).toBeHidden();

		// Her page shows the assigned values. Catalog controls open on request.
		await expect(
			page.locator('[id="section-contact.labels"]').getByText('C Grundpflege', { exact: true }),
		).toBeVisible();
		await expect(page.getByRole('combobox', { name: 'Region' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Merkmal hinzufügen' }).click();
		await expect(page.getByRole('combobox', { name: 'Zuweisung durch' })).toHaveText('Spital');
		await expect(page.getByRole('combobox', { name: 'Region' })).toHaveText('Ins');
		await expect(page.getByRole('button', { name: 'C Grundpflege' })).toHaveAttribute('aria-pressed', 'true');
		await page.keyboard.press('Escape');

		// The list filters by label.
		await page.goto('/#/contacts');
		await page.getByRole('button', { name: /^Filter/ }).click();
		await page.getByRole('checkbox', { name: 'Ins' }).click();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('link').filter({ hasText: 'Lena Merkmal' })).toHaveCount(1);
		await expect(page.locator('tbody tr')).toHaveCount(1);
	},
);

test(
	'adds an employment on request and keeps its optional position visible after saving',
	{ tag: '@contacts' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts?new=1');
		await page.getByLabel('Vorname').fill('Mira');
		await page.getByLabel('Nachname').fill('Arbeitsort');
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		const add = page.getByRole('button', { name: 'Arbeitsverhältnis hinzufügen', exact: true });
		const form = page.getByRole('form', { name: 'Arbeitsverhältnis hinzufügen' });
		await expect(add).toHaveCount(0);
		await expect(form).toHaveCount(0);
		await addContactSection(page, 'Arbeitsverhältnis');
		const party = form.getByRole('combobox', { name: 'Organisation', exact: true });
		await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		await expect(form.getByText('Bitte einen Kontakt wählen.')).toBeVisible();
		await expect(party).toBeFocused();
		await party.click();
		await page
			.getByRole('listbox')
			.getByRole('option', { name: /Concordia/ })
			.click();
		await expect(form.getByLabel('Funktion', { exact: true })).toHaveCount(0);
		await form.getByRole('button', { name: 'Feld hinzufügen' }).click();
		await page.getByRole('menuitem', { name: 'Funktion', exact: true }).click();
		await form.getByLabel('Funktion', { exact: true }).fill('Teamleitung Rehabilitation');
		await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		await expect(form).toHaveCount(0);
		await expect(page.getByRole('listitem').filter({ hasText: 'Teamleitung Rehabilitation' }).last()).toBeVisible();
		await expect(add).toBeFocused();
	},
);

test(
	'links contacts to each other: the GP of a patient shows on both pages, the insurer is a company',
	{ tag: '@contacts' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('row').nth(1).getByRole('link').first().click();
		const patient = (await page.getByRole('heading', { level: 1 }).innerText()).trim();
		// The insurer came over from the old text field as a link to the company.
		const links = page.getByRole('button', { name: /^Beziehungen/ });
		await expect(links).toBeVisible();
		await expect(page.getByText(/^Krankenkasse/).first()).toBeVisible();

		const form = page.getByRole('form', { name: 'Beziehung hinzufügen' });
		const add = page.getByRole('button', { name: 'Beziehung hinzufügen', exact: true });
		await expect(form).toHaveCount(0);
		await add.click();
		await expect(form.getByRole('combobox', { name: 'Art der Beziehung' })).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(add).toBeFocused();
		await add.click();
		await form.getByRole('combobox', { name: 'Art der Beziehung' }).click();
		await page.getByRole('option', { name: 'Hausärzt:in' }).click();
		await form.getByRole('combobox', { name: 'Kontakt wählen' }).click();
		await page.getByPlaceholder('Kontakt suchen …').fill('Hausarztpraxis');
		await page.getByRole('option', { name: /Hausarztpraxis Seeland/ }).click();
		await expect(form.getByRole('textbox', { name: 'Notiz (optional)' })).toHaveCount(0);
		await form.getByRole('button', { name: 'Feld hinzufügen' }).click();
		await page.getByRole('menuitem', { name: 'Notiz', exact: true }).click();
		await form.getByRole('textbox', { name: 'Notiz (optional)' }).fill('seit 2019');
		await form.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		// The innermost item: the section's list sits inside the page's own lists.
		const row = page.getByRole('listitem').filter({ hasText: 'Hausarztpraxis Seeland' }).last();
		await expect(row).toContainText('Hausärzt:in');
		await expect(row).toContainText('seit 2019');

		// The other way round on the practice's page.
		await row.getByRole('link', { name: 'Hausarztpraxis Seeland', exact: true }).click();
		await expect(page.getByRole('listitem').filter({ hasText: patient }).last()).toContainText('Hausärzt:in von');
	},
);

test(
	'keeps a client’s status on the role: ended clients leave the list and the plan, paused ones get no visits',
	{ tag: ['@spitex', '@contacts'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page).toHaveURL(/#\/dashboard$/);
		await page.goto('/#/spitex/clients');
		const rows = page.getByRole('main').getByRole('row');
		await expect(rows.nth(1)).toBeVisible();
		const shown = await rows.count();
		// The demo has one ended client: shown only when asked for (status behind «Filter»).
		await page.getByRole('button', { name: 'Filter', exact: true }).click();
		const filters = page.locator('[data-slot="popover-content"]');
		await filters.getByRole('combobox', { name: 'Status' }).click();
		await page.getByRole('option', { name: 'Beendet', exact: true }).click();
		await expect(rows).toHaveCount(2);
		await filters.getByRole('combobox', { name: 'Status' }).click();
		await page.getByRole('option', { name: 'Alle ausser beendet' }).click();
		await expect(rows).toHaveCount(shown);
		await page.keyboard.press('Escape');

		// Pausing a client on their page: no new visit can be planned for them.
		// Active clients carry no badge: the first one without any.
		const row = rows.filter({ hasNot: page.getByText(/^(Anfrage|Pausiert|Im Spital|Beendet)$/) }).nth(1);
		const name = (await row.getByRole('link').first().innerText()).trim();
		await row.getByRole('link').first().click();
		await page.getByRole('combobox', { name: 'Status' }).click();
		await page.getByRole('option', { name: 'Pausiert' }).click();
		await expect(page.getByText('Zurzeit keine neuen Einsätze: Pausiert.', { exact: true })).toBeVisible();
		await page.getByRole('main').getByRole('link', { name: 'Klient:innen', exact: true }).click();
		await expect(rows.filter({ hasText: name })).toContainText('Pausiert');
	},
);

test(
	'adds a client from the open visits and plans their first visit',
	{ tag: ['@spitex', '@contacts'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		const add = page.getByRole('button', { name: 'Einsatz für Klient:in planen' }).last();
		await expect(add).toHaveCSS('opacity', '0');
		await page.getByText('Offene Einsätze', { exact: true }).first().hover();
		await expect(add).toHaveCSS('opacity', '1');
		// The «+» first offers the clients already in care: picking one plans another visit for them.
		await add.click();
		await page.getByRole('combobox', { name: 'Klient:in suchen' }).fill('Laura');
		await page.getByRole('option', { name: /Laura/ }).first().click();
		const visit = page.getByRole('dialog', { name: 'Neuer Termin' });
		await expect(visit.locator('#a-contact')).toContainText('Laura');
		await visit.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(visit).toBeHidden();
		// Or it takes on a new client and plans their first visit.
		await page.getByText('Offene Einsätze', { exact: true }).first().hover();
		await add.click();
		await page.getByRole('option', { name: 'Neue:r Klient:in' }).click();
		await page.getByLabel('Vorname').fill('Rosa');
		await page.getByLabel('Nachname').fill('Planbar');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(visit.locator('#a-contact')).toHaveText('Rosa Planbar');
		await expect(visit.getByLabel('Tätigkeit', { exact: true })).toHaveValue('');
	},
);

test(
	'opens the client week from an open visit and can still edit a single appointment',
	{ tag: ['@spitex', '@contacts'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex?date=2026-11-24');
		const card = page
			.getByRole('listitem')
			.filter({ has: page.getByRole('button', { name: /zuweisen an$/ }) })
			.first();
		const edit = card.getByRole('button', { name: /^Behandlungsplan von .+ bearbeiten$/ });
		await expect(edit).toHaveCSS('opacity', '0');
		await card.hover();
		await expect(edit).toHaveCSS('opacity', '1');
		await edit.click();
		await expect(page.getByRole('dialog', { name: /Behandlungsplan/ })).toBeVisible();
		await page.keyboard.press('Escape');
		await card.getByRole('button', { name: 'Weitere Aktionen' }).click();
		await page.getByRole('menuitem', { name: /Angaben von .+ bearbeiten/ }).click();
		const contact = page.getByRole('dialog', { name: 'Kontakt bearbeiten' });
		if (!(await contact.getByLabel('Telefon').isVisible())) await addContactField(page, 'Telefon');
		await contact.getByLabel('Telefon').fill('+41 32 555 66 77');
		await contact.getByRole('button', { name: 'Speichern' }).click();
		await expect(contact).toBeHidden();
		await expect(page.getByRole('dialog', { name: 'Neuer Termin' })).toHaveCount(0);
		const week = card.getByRole('button', { name: /^Wochenplan von .+ bearbeiten$/ });
		await week.click();
		const sheet = page.getByRole('dialog', { name: /^Wochenplan/ });
		await expect(sheet).toBeVisible();
		await expect(page.getByRole('dialog', { name: 'Kontakt bearbeiten' })).toHaveCount(0);
		await expect(sheet.getByRole('button', { name: /Einsatz hinzufügen/ })).toHaveCount(7);
		const single = sheet.getByRole('button', { name: 'Nur dieser Einsatz' });
		await single.click();
		const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
		await expect(editor.locator('#a-contact')).toBeVisible();
		const title = editor.getByLabel('Tätigkeit', { exact: true });
		await title.click();
		await expect(title).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(editor).toBeHidden();
		await expect(single).toBeFocused();
		await single.press('Enter');
		await expect(editor.locator('#a-date')).toBeFocused();
	},
);

test('hides weekdays in week and month view and brings them back', { tag: '@calendar' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=week');
	const heads = page.locator('[data-grid-head]');
	await expect(heads).toHaveCount(7);
	await page.getByRole('button', { name: '«Sa» ausblenden' }).click();
	await page.getByRole('button', { name: '«So» ausblenden' }).click();
	await expect(heads).toHaveCount(5);
	const restore = page.getByRole('button', { name: 'Sa, So ausgeblendet' });
	await expect(restore).toBeVisible();

	// The month view leaves out the same days.
	await page.goto('/#/calendar?view=month');
	await expect(page.getByRole('button', { name: '«Sa» ausblenden' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: '«Mo» ausblenden' })).toBeAttached();
	await restore.click();
	await expect(page.getByRole('button', { name: '«So» ausblenden' })).toBeAttached();
	await expect(restore).toBeHidden();
});

test('jumps to a day, week or month from the small calendar', { tag: '@calendar' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=week');
	await page.getByRole('button', { name: 'Datum wählen' }).click();
	const picker = page.getByRole('dialog');
	// A year leads on to its months; a month opens the month view.
	await picker.getByRole('button', { name: 'Jahr', exact: true }).click();
	await picker.getByRole('button', { name: '2027', exact: true }).click();
	await picker.getByRole('button', { name: 'Februar 2027' }).click();
	await expect(picker).toBeHidden();
	await expect(page.getByRole('heading', { level: 2, name: 'Februar 2027' })).toBeVisible();
	await expect(page).toHaveURL(/unit=month/);

	// A week opens the week view; arrow keys move between the weeks.
	await page.getByRole('button', { name: 'Datum wählen' }).click();
	await picker.getByRole('button', { name: 'Woche', exact: true }).click();
	await picker.getByRole('button', { name: /^KW 6,/ }).focus();
	await page.keyboard.press('ArrowDown');
	await expect(picker.getByRole('button', { name: /^KW 7,/ })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { level: 2, name: '15. Feb. – 21. Feb. 2027' })).toBeVisible();

	// The Spitex day planning jumps to the picked day.
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	// Each person shows the day's load; the week's load is a click away.
	await expect(page.getByText(/^\d+:\d{2} \/ 8:00 h$/).first()).toBeVisible();
	await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
	await expect(page.getByRole('menuitem', { name: 'Wochenauslastung' })).toBeVisible();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Datum wählen' }).click();
	await picker.getByRole('button', { name: 'Montag, 30. November 2026' }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'Montag, 30. November 2026' })).toBeVisible();
});

test('releases a week of the Spitex plan to the staff and withdraws it again', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	// The current week of the demo is released; next week is still a draft.
	const status = page.getByRole('status').filter({ hasText: /KW \d+ ·/ });
	await expect(status).toContainText('Freigegeben');
	await page.getByRole('button', { name: 'Datum wählen' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Woche', exact: true }).click();
	await page.getByRole('dialog').locator('[aria-pressed="true"][data-cell]').focus();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await expect(status).toContainText('Entwurf');
	await expect(status).toContainText('Mitarbeitende sehen diese Woche noch nicht.');
	// The state is a menu: who sees the week, and the release itself.
	const state = page.getByRole('button', { name: /^KW \d+ · Entwurf$/ });
	await expect(state).toHaveText(/Entwurf/);
	await state.click();
	await expect(page.getByRole('menu')).toContainText('Mitarbeitende sehen diese Woche noch nicht.');
	await page.getByRole('menuitem', { name: 'Woche freigeben' }).click();
	const dialog = page.getByRole('dialog', { name: /KW \d+/ });
	await expect(dialog).toContainText(/\d+ Einsätze für \d+ Mitarbeitende werden sichtbar/);
	await dialog.getByRole('button', { name: 'Woche freigeben' }).click();
	await expect(page.getByText(/^KW \d+ freigegeben$/)).toBeVisible();
	await expect(status).toContainText('Freigegeben');
	await expect(status).toContainText('von Besi Morina');

	await page.getByRole('button', { name: /^KW \d+ · Freigegeben$/ }).click();
	await page.getByRole('menuitem', { name: 'Freigabe entziehen' }).click();
	await dialog.getByRole('button', { name: 'Freigabe entziehen' }).click();
	await expect(status).toContainText('Entwurf');
	await state.click();
	await expect(page.getByRole('menuitem', { name: 'Woche freigeben' })).toBeVisible();
});

test(
	'shows staff only their own visits, and a week only once it is released',
	{ tag: ['@spitex', '@auth'] },
	async ({ page }) => {
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		// No plan, no clients, no team calendar: the calendar holds only the own visits.
		const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
		await expect(navigation.getByRole('link', { name: 'Kalender' })).toBeVisible();
		await expect(navigation.getByRole('link', { name: 'Spitex' })).toHaveCount(0);
		await expect(navigation.getByRole('link', { name: 'Kontakte' })).toHaveCount(0);
		await page.goto('/#/spitex/clients');
		await expect(page.getByText('Kein Zugriff')).toBeVisible();

		// The old address still leads there: the list of the own visits.
		await page.goto('/#/visits');
		await expect(page).toHaveURL(/view=list/);
		await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
		await expect(page.getByRole('tab', { name: 'Team' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Nur meine' })).toHaveCount(0);
		const visits = page.getByRole('listitem').filter({ hasText: /\d+ min/ });
		await expect(visits.first()).toBeVisible();
		// The address opens the route; whom to call waits behind «Kontakte ▾».
		await expect(visits.first().getByRole('link', { name: /^Route zu .+ in Google Maps/ })).toHaveAttribute(
			'href',
			/google\.com\/maps\/dir\/\?api=1&destination=/,
		);
		await expect(visits.first().getByText('Hausärzt:in:')).toBeHidden();
		await visits
			.first()
			.getByRole('button', { name: /^Kontakte/ })
			.click();
		await expect(visits.first().getByRole('link', { name: /^\+41/ })).toHaveAttribute('href', /^tel:/);
		// Whom to call for the client: the GP (and for some the emergency contact), nothing else of their links.
		await expect(visits.first().getByText('Hausärzt:in:')).toBeVisible();
		await expect(visits.first().getByRole('link', { name: /^Dr\. med\. .+ anrufen/ })).toHaveAttribute('href', /^tel:/);
		await expect(page.getByText('Krankenkasse:')).toHaveCount(0);
		// Next week is a draft: nothing of it shows.
		await page.getByRole('button', { name: 'Weiter', exact: true }).click();
		await expect(page.getByText(/Der Plan für KW \d+ ist noch in Arbeit/)).toBeVisible();
		await expect(visits).toHaveCount(0);

		// The planner releases next week …
		await switchAccount(page, 'besi@stille.ch');
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		for (let day = 0; day < 7; day++) await page.getByRole('button', { name: 'Weiter', exact: true }).click();
		await page.getByRole('button', { name: /^KW \d+ · Entwurf$/ }).click();
		await page.getByRole('menuitem', { name: 'Woche freigeben' }).click();
		await page
			.getByRole('dialog', { name: /KW \d+/ })
			.getByRole('button', { name: 'Woche freigeben' })
			.click();
		await expect(page.getByText(/^KW \d+ freigegeben$/)).toBeVisible();

		// … and Daniel hears about it: the notification leads to the week, which is there, read-only.
		await switchAccount(page, 'daniel.moser@spitex-seeland.ch');
		await page.getByRole('button', { name: /Benachrichtigungen/ }).click();
		await page.getByRole('button', { name: /Dein Einsatzplan für KW \d+ ist da\./ }).click();
		await expect(page).toHaveURL(/#\/calendar\?.*date=\d{4}-\d{2}-\d{2}/);
		await expect(visits.first()).toBeVisible();
		await expect(page.getByRole('button', { name: /freigeben|Zuweisen|Neuer Einsatz/ })).toHaveCount(0);

		// On a phone the bar at the bottom offers only what the role may open.
		await page.setViewportSize({ width: 390, height: 800 });
		const bar = page.getByRole('navigation', { name: 'Schnellnavigation' });
		await expect(bar.getByRole('link')).toHaveText(['Start', 'Kalender', 'Meldungen']);
	},
);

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

test(
	'shows only the current workspace’s booked modules and keeps subscription management accessible',
	{ tag: ['@auth', '@settings', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
		await expect(navigation.getByRole('link', { name: /^Physio\b/ })).toBeVisible();
		await expect(navigation.locator('a').filter({ hasText: /Spitex/ })).toHaveCount(0);

		// An owner following an old bookmark can still manage the subscription.
		await page.goto('/#/spitex');
		await expect(page.getByText('Spitex ist nicht gebucht', { exact: true })).toBeVisible();
		await page.getByRole('link', { name: 'Abo anpassen' }).click();
		await expect(page).toHaveURL(/#\/settings\/billing\?module=spitex/);

		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(navigation.getByRole('link', { name: /^Spitex/ })).toBeVisible();
		await expect(navigation.getByRole('link', { name: 'Kalender' })).toBeVisible();
		await expect(navigation.locator('a').filter({ hasText: 'Physio' })).toHaveCount(0);
	},
);

test(
	'hides unavailable destinations from a care worker’s navigation, commands and shortcuts',
	{ tag: ['@auth', '@shell', '@spitex'] },
	async ({ page }) => {
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
		await expect(navigation.getByRole('link', { name: 'Kalender' })).toBeVisible();
		for (const name of ['Kontakte', 'Finanzen', 'Physio'])
			await expect(navigation.locator('a').filter({ hasText: name })).toHaveCount(0);

		await page.keyboard.press('ControlOrMeta+k');
		const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
		const search = palette.getByRole('combobox');
		const unavailable = ['Finanzen', 'Physio', 'Neue Rechnung', 'Neuer Kontakt'];
		await expect(palette.getByRole('option', { name: 'Kalender' })).toBeVisible();
		for (const name of unavailable) await expect(palette.getByRole('option', { name, exact: true })).toHaveCount(0);
		await search.fill('Kalender');
		await expect(palette.getByRole('option', { name: /Kalender/ }).first()).toBeVisible();
		for (const name of unavailable) {
			await search.fill(name);
			await expect(palette.getByRole('option').filter({ hasText: name })).toHaveCount(0);
		}
		await search.press('Escape');
		await expect(palette).toBeHidden();

		await navigation.getByRole('link', { name: 'Kalender' }).click();
		await expect(page).toHaveURL(/#\/calendar/);
		await page.keyboard.press('g');
		await page.keyboard.press('f');
		await page.keyboard.press('?');
		const shortcuts = page.getByRole('dialog', { name: 'Tastenkürzel' });
		await expect(shortcuts.getByText('Start', { exact: true })).toBeVisible();
		await expect(shortcuts.getByText('Finanzen', { exact: true })).toHaveCount(0);
		await expect(shortcuts.getByText('Physio', { exact: true })).toHaveCount(0);
		await expect(page).toHaveURL(/#\/calendar/);
		await page.keyboard.press('Escape');
		await expect(shortcuts).toBeHidden();
		await page.keyboard.press('g');
		await page.keyboard.press('d');
		await expect(page).toHaveURL(/#\/dashboard$/);
	},
);

test(
	'acts on mails from the list: hover buttons, Ctrl-click, right-click and undo',
	{ tag: '@mail' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/mail');
		const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
		const first = rows.nth(0);
		const second = rows.nth(1);
		// Hovering shows the buttons for the row; starring needs no opening.
		await first.hover();
		await first.getByRole('button', { name: 'Markieren', exact: true }).click();
		await expect(first.getByRole('button', { name: 'Markierung entfernen' })).toHaveAttribute('aria-pressed', 'true');
		// A click opens the mail beside the list; Ctrl-click adds a second one and the bar for both appears.
		await first.getByRole('button').first().click();
		await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible();
		await second
			.getByRole('button')
			.first()
			.click({ modifiers: ['ControlOrMeta'] });
		const bar = page.getByRole('region', { name: 'Auswahl' });
		await expect(bar).toContainText('2 ausgewählt');
		await bar.getByRole('button', { name: 'Archivieren' }).click();
		await expect(page.getByText('2 Mails verschoben nach Archiv')).toBeVisible();
		await expect(bar).toBeHidden();
		await page.getByRole('button', { name: 'Rückgängig' }).click();
		await expect(page.getByText('Rückgängig gemacht')).toBeVisible();
		// Right-click: the same actions as a menu.
		await rows.nth(0).click({ button: 'right' });
		await expect(page.getByRole('menuitem', { name: 'Antworten' })).toBeVisible();
		await page.keyboard.press('Escape');
		// Ctrl+A selects every mail of the folder, Escape clears the selection.
		await rows.nth(0).getByRole('button').first().focus();
		await page.keyboard.press('ControlOrMeta+a');
		await expect(bar).toContainText(`${await rows.count()} ausgewählt`);
		await page.keyboard.press('Escape');
		await expect(bar).toBeHidden();
	},
);

test(
	'marks files with a click, opens them with a double click and moves several at once',
	{ tag: '@documents' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/documents');
		// The search lists the files of every folder.
		await page.getByRole('searchbox', { name: 'Dateien suchen' }).fill('.');
		const rows = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
		const first = rows.nth(0);
		const name = (await first.getByRole('button').first().innerText()).split('\n')[0].trim();
		await first.getByRole('button').first().click();
		await expect(first.getByRole('button').first()).toHaveAttribute('aria-current', 'true');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await first.getByRole('button').first().dblclick();
		await expect(page.getByRole('dialog', { name })).toBeVisible();
		await page.keyboard.press('Escape');
		// Shift-click picks the range; the bar's menu moves all of them.
		await rows
			.nth(1)
			.getByRole('button')
			.first()
			.click({ modifiers: ['Shift'] });
		const bar = page.getByRole('region', { name: 'Auswahl' });
		await expect(bar).toContainText('2 ausgewählt');
		await bar.getByRole('button', { name: 'Weitere Aktionen' }).click();
		await page.getByRole('menuitem', { name: 'Verschieben nach' }).click();
		// «Belege» holds no files yet, so both move.
		await page.getByRole('menuitem', { name: 'Belege', exact: true }).click();
		await expect(page.getByText('2 Dateien verschoben')).toBeVisible();
		await page.getByRole('button', { name: 'Rückgängig' }).click();
		await expect(rows.filter({ hasText: name })).toHaveCount(1);
	},
);

test(
	'works the mail and the files with the keyboard and lists the keys under «?»',
	{ tag: ['@mail', '@documents', '@shell'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/mail');
		const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
		await expect(rows.first()).toBeVisible();
		const count = await rows.count();
		// ↓ opens the first mail, S stars it, E archives it.
		await page.keyboard.press('ArrowDown');
		await expect(rows.first().getByRole('button').first()).toBeFocused();
		await expect(page.getByRole('article').getByRole('heading', { level: 2 })).toBeVisible();
		const star = page.getByRole('article').getByRole('button', { name: /^(Markieren|Markierung entfernen)$/ });
		const wasStarred = (await star.getAttribute('aria-pressed')) === 'true';
		await page.keyboard.press('s');
		await expect(star).toHaveAttribute('aria-pressed', String(!wasStarred));
		await page.keyboard.press('e');
		await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
		await expect(rows).toHaveCount(count - 1);
		await page.keyboard.press('?');
		const overview = page.getByRole('dialog', { name: 'Tastenkürzel' });
		await expect(overview.getByRole('region', { name: 'Auf dieser Seite' })).toContainText('Antworten');
		await page.keyboard.press('Escape');

		await page.goto('/#/documents');
		await page
			.getByRole('button', { name: /^Formulare/ })
			.first()
			.click();
		const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
		await expect(files.first()).toBeVisible();
		await page.getByRole('heading', { level: 1 }).click();
		await page.keyboard.press('ArrowDown');
		await expect(files.first().getByRole('button').first()).toHaveAttribute('aria-current', 'true');
		await page.keyboard.press('F2');
		await expect(page.getByRole('dialog', { name: 'Umbenennen' })).toBeVisible();
		await page.keyboard.press('Escape');
		// Backspace goes up to the parent folder.
		await page.getByRole('heading', { level: 1 }).click();
		await page.keyboard.press('Backspace');
		await expect(page.getByRole('navigation', { name: 'Ordnerpfad' }).getByRole('button')).toHaveCount(1);
	},
);

test(
	'answers right under the conversation and drags mails onto a folder or a task',
	{ tag: ['@mail', '@planner'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/mail');
		const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
		await rows.first().getByRole('button').first().click();
		const reader = page.getByRole('article').first();
		const reply = page.getByRole('form', { name: 'Antworten' });
		await reply.getByRole('textbox').fill('Danke, bis dann.');
		await reply.getByRole('textbox').press('ControlOrMeta+Enter');
		await expect(page.getByText('Mail gesendet')).toBeVisible();
		// The answer joins the conversation: the earlier mail folds, the answer is open.
		await expect(page.getByText(/^2 Mails im Verlauf$/)).toBeVisible();
		await expect(reader.page().getByText('Danke, bis dann.')).toBeVisible();

		// Dragging a mail onto «Archiv» moves it; while dragging, «Als Aufgabe» appears as a target too.
		const count = await rows.count();
		await rows.nth(1).dragTo(page.getByRole('navigation', { name: 'Ordner' }).getByRole('button', { name: 'Archiv' }));
		await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
		await expect(rows).toHaveCount(count - 1);
		// The target only exists once the drag started, so the mouse is moved by hand.
		await rows.nth(1).hover();
		await page.mouse.down();
		await page.mouse.move(400, 300, { steps: 5 });
		const task = page.getByRole('navigation', { name: 'Ordner' }).getByText('Als Aufgabe', { exact: true });
		const box = (await task.boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
		await page.mouse.up();
		await expect(page.getByText('Aufgabe aus Mail erstellt')).toBeVisible();
	},
);

test(
	'filters the search, snoozes a mail until tomorrow and shows what CLinks knows about the sender',
	{ tag: ['@mail', '@contacts'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/mail');
		const folders = page.getByRole('navigation', { name: 'Ordner' });
		const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
		await expect(rows.first()).toBeVisible();
		const unread = Number(
			await folders
				.getByRole('button', { name: /^Posteingang/ })
				.innerText()
				.then((text) => text.match(/\d+/)?.[0] ?? '0'),
		);
		await page.getByRole('searchbox', { name: 'Mails durchsuchen' }).fill('ist:ungelesen');
		await expect(page.getByText(/^Filter: von:/)).toBeVisible();
		await expect(rows).toHaveCount(unread);
		await page.getByRole('searchbox', { name: 'Mails durchsuchen' }).fill('');

		// Später erinnern: out of the inbox, under «Zurückgestellt» until tomorrow.
		const count = await rows.count();
		await rows.first().click({ button: 'right' });
		await page.getByRole('menuitem', { name: 'Später erinnern' }).click();
		await page.getByRole('menuitem', { name: /^Morgen früh/ }).click();
		await expect(page.getByText(/^Zurückgestellt bis /)).toBeVisible();
		await expect(rows).toHaveCount(count - 1);
		await folders.getByRole('button', { name: /^Zurückgestellt/ }).click();
		const snoozed = page.getByRole('list', { name: 'Zurückgestellt' }).getByRole('listitem');
		await expect(snoozed).toHaveCount(1);
		await snoozed.first().hover();
		await snoozed.first().getByRole('button', { name: 'Jetzt zurückholen' }).click();
		await expect(page.getByText('Zurück im Ordner')).toBeVisible();

		// The sender's name in an open mail opens a card about them.
		await folders.getByRole('button', { name: /^Posteingang/ }).click();
		await rows.first().getByRole('button').first().click();
		await page.getByRole('article').first().locator('[data-slot="hover-card-trigger"]').first().hover();
		await expect(page.getByRole('group', { name: /^Über / })).toBeVisible();
	},
);

test(
	'shows files as tiles, sorts them, previews the marked one and pins folders like Explorer',
	{ tag: '@documents' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/documents');
		const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
		// Pinning a folder puts it at the top of the sidebar.
		await page.getByRole('button', { name: 'Aktionen für «Formulare»' }).last().click();
		await page.getByRole('menuitem', { name: 'Anheften' }).click();
		await expect(page.getByRole('navigation', { name: 'Schnellzugriff' })).toContainText('Formulare');
		// Dropping a file on a step of the path moves it there.
		await page.getByRole('navigation', { name: 'Schnellzugriff' }).getByRole('button', { name: 'Formulare' }).click();
		await files
			.first()
			.dragTo(page.getByRole('navigation', { name: 'Ordnerpfad' }).getByRole('button', { name: 'Alle Dateien' }));
		await expect(page.getByText('Verschoben', { exact: true })).toBeVisible();

		await page.getByRole('navigation', { name: 'Ordnerpfad' }).getByRole('button', { name: 'Alle Dateien' }).click();
		await page.getByRole('searchbox', { name: 'Dateien suchen' }).fill('.');
		await page.getByRole('button', { name: 'Sortieren nach Grösse' }).click();
		await expect(page.getByRole('button', { name: 'Sortieren nach Grösse' })).toHaveAttribute('aria-pressed', 'true');
		// A marked file shows beside the list; opening it counts it under «Zuletzt geöffnet».
		await files.first().getByRole('button').first().click();
		const name = (await files.first().getByRole('button').first().innerText()).split('\n')[0].trim();
		await expect(page.getByRole('complementary', { name: `Details zu ${name}` })).toBeVisible();
		await files.first().getByRole('button').first().dblclick();
		await expect(page.getByRole('dialog', { name })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name })).toBeHidden();
		await expect(
			page.getByRole('navigation', { name: 'Schnellzugriff' }).getByRole('button', { name: /^Zuletzt geöffnet\s*1$/ }),
		).toBeVisible();
		// Several files download as one ZIP.
		await page.keyboard.press('ControlOrMeta+a');
		const download = page.waitForEvent('download');
		await page.getByRole('region', { name: 'Auswahl' }).getByRole('button', { name: 'Als ZIP herunterladen' }).click();
		expect((await download).suggestedFilename()).toBe('Alle Dateien.zip');
		await page.keyboard.press('Escape');
		// Tiles: the same files with a picture.
		await page.getByRole('button', { name: 'Karten' }).click();
		await expect(files.first().locator('img, svg').first()).toBeVisible();
		await page.getByRole('button', { name: 'Tabelle' }).click();
	},
);

test(
	'does not offer an action for missing invoice and file links',
	{ tag: ['@finance', '@documents'] },
	async ({ page }) => {
		for (const route of ['invoice-link', 'share']) {
			await page.goto('/#/' + route + '/unavailable');
			await expect(page.getByRole('heading', { name: 'Link nicht verfügbar' })).toBeVisible();
			await expect(page.getByRole('alert')).toContainText('Dieser Link');
			await expect(page.getByRole('form')).toHaveCount(0);
			await expect(page.getByRole('button', { name: /Vorschau|herunterladen/i })).toHaveCount(0);
			await page
				.getByRole('button', { name: /^Sprachen/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: 'English' }).click();
			await expect(page.getByRole('alert')).toContainText(
				route === 'share' ? 'This link no longer works' : 'This link is invalid or has expired',
			);
			await page
				.getByRole('button', { name: /^Languages/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
			await expect(page.getByRole('alert')).toContainText('Dieser Link');
		}
	},
);

test(
	'finds a file by its text and shares it by a link that works without an account',
	{ tag: '@documents' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/documents');
		await page.getByRole('searchbox', { name: 'Dateien suchen' }).fill('Laufzeit');
		const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
		await expect(files).toHaveCount(1);
		await expect(files.first()).toContainText('Mietvertrag Praxis.txt');
		await expect(files.first()).toContainText('Laufzeit bis 2029');

		await files.first().click({ button: 'right' });
		await page.getByRole('menuitem', { name: 'Teilen-Link' }).click();
		const dialog = page.getByRole('dialog', { name: 'Teilen-Link' });
		await dialog.getByRole('button', { name: '1 Woche' }).click();
		await dialog.getByRole('button', { name: 'Link erstellen' }).click();
		const link = await dialog.getByRole('textbox', { name: 'Link zum Teilen' }).inputValue();
		expect(link).toMatch(/#\/share\/[0-9a-f]{32}$/);
		await expect(dialog.getByRole('region', { name: 'Aktive Links' })).toContainText('0× geöffnet');
		await page.keyboard.press('Escape');

		await page.goto(link.slice(link.indexOf('#') - 1).replace(/^\//, '/'));
		await expect(page.getByRole('heading', { name: 'Mietvertrag Praxis.txt' })).toBeVisible();
		await page.setViewportSize({ width: 320, height: 760 });
		const preview = page.getByRole('button', { name: 'Vorschau', exact: true });
		await preview.press('Enter');
		await expect(page.getByRole('dialog')).toContainText('Laufzeit bis 2029');
		await page.keyboard.press('Escape');
		await expect(preview).toBeFocused();
		const download = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Herunterladen' }).click();
		expect((await download).suggestedFilename()).toBe('Mietvertrag Praxis.txt');
		// The original URL may still be open, but the next action must validate access again.
		const now = await page.evaluate(() => Date.now());
		await page.clock.setFixedTime(new Date(now + 8 * 86400000));
		await preview.click();
		await expect(page.getByRole('alert')).toContainText('Dieser Link gilt nicht mehr');
		await expect(page.getByRole('main')).not.toContainText('Mietvertrag Praxis');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Herunterladen' })).toHaveCount(0);
	},
);

const scanPhoto = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAADwAAABQCAIAAADKqIEEAAAAkklEQVR4Xu3bsQkDMRBFwbvDxagE9R+pLOPQyYUDC28a0Oexqe611jXNM23wT6OVSiuVViqtfN4fOueoJX/23i/vdh5KpZVKK5VWKq1UWqm0Umml0kqllUorlVYqrVRaqbRSaaXSSqWVSiuVViqtVFqptFJppdJKpZVKK5VWKq2MLH33+wIZeR6NViqtVFoZWfoL6jcEkd0RupUAAAAASUVORK5CYII=',
	'base64',
);

for (const width of [390, 1440]) {
	test.describe('document selection ' + width, () => {
		test.use({
			viewport: { width, height: width === 390 ? 844 : 900 },
			hasTouch: width === 390,
			isMobile: width === 390,
		});
		test(
			'compares file contents in the current folder and wraps long names',
			{ tag: '@documents' },
			async ({ page }) => {
				await signIn(page);
				await page.goto('/#/documents');
				const input = page.locator('input[type=file]').first();
				const name = 'Bericht'.repeat(18) + '.txt';
				const file = (value: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(value) });
				const list = page.getByRole('list', { name: 'Dateien' });
				const panel = page.getByRole('region', { name: 'Upload-Details' });
				await input.setInputFiles(file('Plan A'));
				await expect(list.getByText(name, { exact: true })).toHaveCount(1);
				await input.setInputFiles(file('Plan A'));
				await expect(panel).toContainText('Identische Datei');
				await expect(list.getByText(name, { exact: true })).toHaveCount(1);
				await input.setInputFiles(file('Plan B'));
				await expect(list.getByText(name, { exact: true })).toHaveCount(2);
				await expect(panel).toContainText('1 von 1 gespeichert');
				expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
				await panel.getByRole('button').click();
				await expect(panel).toHaveCount(0);
			},
		);
	});
}

// «Teilen → CLinks»: the service worker stores the files before opening the page.
async function receiveSharedFiles(page: Page, names: string[]) {
	await page.evaluate(async (files) => {
		const cache = await caches.open('clinks-shared-files');
		for (const name of files) {
			await cache.put(
				new URL('shared/' + name, location.href).href,
				new Response(name, { headers: { 'content-type': 'text/plain', 'x-file-name': encodeURIComponent(name) } }),
			);
		}
	}, names);
	await page.goto('/#/documents?shared=1');
	return page.getByRole('dialog', { name: 'In CLinks speichern' });
}

test('receives multiple files from another app on a phone', { tag: ['@documents', '@sync'] }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await signIn(page);
	const names = Array.from({ length: 6 }, (_, index) => 'Überweisung-' + 'Befund'.repeat(9) + '-' + index + '.txt');
	const shared = await receiveSharedFiles(page, names);
	await expect(shared).toHaveAccessibleDescription('6 Dateien wurden mit CLinks geteilt. Wähle den Ordner dafür.');
	const items = shared.getByRole('listitem');
	await expect(items).toHaveCount(names.length);
	for (const name of names) {
		const label = shared.getByText(name, { exact: true });
		expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(
			true,
		);
	}
	const list = shared.getByRole('region', { name: 'Dateien' });
	await expect(list).toHaveAttribute('tabindex', '0');
	await list.press('End');
	await expect(items.last()).toBeInViewport({ ratio: 0.95 });
	const folder = shared.getByRole('combobox', { name: 'Ordner' });
	await page.keyboard.press('Tab');
	await expect(folder).toBeFocused();
	await folder.click();
	await page.getByRole('option', { name: 'Verträge' }).click();
	await expect(folder).toContainText('Verträge');
	await shared.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(shared).toBeHidden();
});

test(
	'scans two pages into one PDF, takes files shared into CLinks and keeps a folder offline',
	{ tag: ['@documents', '@sync'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/documents');
		await page.getByRole('button', { name: 'Scannen' }).click();
		const scan = page.getByRole('dialog', { name: 'Scannen' });
		const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: scanPhoto });
		await scan.getByLabel('Seite fotografieren').setInputFiles([photo('seite-1.png'), photo('seite-2.png')]);
		await expect(scan.getByRole('img', { name: 'Seite 2' })).toBeVisible();
		await scan.getByRole('button', { name: 'Drehen' }).first().click();
		await scan.getByLabel('Name').fill('Arztzeugnis');
		await scan.getByRole('button', { name: 'Als PDF speichern (2 Seiten)' }).click();
		await expect(page.getByText('«Arztzeugnis.pdf» hochgeladen')).toBeVisible();
		await expect(page.getByRole('list', { name: 'Dateien' })).toContainText('Arztzeugnis.pdf');

		const uploaded = page.getByRole('list', { name: 'Dateien' }).getByText('Arztzeugnis.pdf', { exact: true });
		await uploaded.click();
		const pane = page.getByRole('complementary', { name: /Arztzeugnis/ });
		await expect(pane.locator('figure[aria-busy="false"] canvas')).toBeVisible();
		await pane.getByRole('button', { name: 'Vorschau' }).click();
		const preview = page.getByRole('dialog', { name: 'Arztzeugnis.pdf' });
		await expect(preview.locator('figure[aria-busy="false"] canvas')).toBeVisible();
		await page.keyboard.press('Escape');

		const shared = await receiveSharedFiles(page, ['Labor.txt']);
		await expect(shared).toHaveAccessibleDescription('Eine Datei wurde mit CLinks geteilt. Wähle den Ordner dafür.');
		await expect(shared).toContainText('Labor.txt');
		await expect(shared.getByRole('region', { name: 'Dateien' })).not.toHaveAttribute('tabindex', '0');
		await shared.getByRole('button', { name: 'Speichern' }).click();
		const panel = page.getByRole('region', { name: 'Upload-Details' });
		await expect(panel).toContainText('1 von 1 gespeichert');
		await expect(panel).toContainText('Labor.txt');
		await expect(page.getByRole('list', { name: 'Dateien' })).toContainText('Labor.txt');

		// Offline: the folder's files are marked as kept on the device.
		await page.getByRole('button', { name: 'Aktionen für «Verträge»' }).last().click();
		await page.getByRole('menuitem', { name: 'Offline verfügbar machen' }).click();
		await expect(page.getByText('«Verträge» ist auf diesem Gerät offline verfügbar')).toBeVisible();
		await page
			.getByRole('navigation', { name: 'Ordner' })
			.getByRole('button', { name: /^Verträge/ })
			.click();
		await expect(page.getByRole('list', { name: 'Dateien' }).getByLabel('Offline verfügbar').first()).toBeVisible();
	},
);

test('keeps the shortcuts dialog reachable on a landscape phone', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/mail');
	await page.getByRole('button', { name: 'Kontomenü' }).click();
	await page.getByRole('menuitem', { name: /Tastenkürzel/ }).click();
	const overview = page.getByRole('dialog', { name: 'Tastenkürzel' });
	await page.setViewportSize({ width: 844, height: 390 });
	await expect
		.poll(() =>
			overview.evaluate((dialog) => {
				const rect = dialog.getBoundingClientRect();
				return rect.top >= 0 && rect.bottom <= innerHeight && dialog.scrollHeight > dialog.clientHeight;
			}),
		)
		.toBe(true);
	await overview.locator('kbd').last().scrollIntoViewIfNeeded();
	await expect(overview.locator('kbd').last()).toBeInViewport();
	await page.screenshot({ path: test.info().outputPath('shortcuts-landscape.png') });
	await page.keyboard.press('Escape');
	await expect(overview).toHaveCount(0);
});

test(
	'bundles eight open visits into one dashboard line that leads to the plan',
	{ tag: ['@shell', '@spitex'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.evaluate(() => {
			const key = 'clinks.workspace.database.v2';
			const snapshot = JSON.parse(localStorage.getItem(key)!);
			const sample = snapshot.appointments.find((a: { kind: string }) => a.kind === 'spitex');
			const tomorrow = new Date();
			tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
			tomorrow.setUTCHours(10, 0, 0, 0);
			snapshot.invoices = [];
			snapshot.tasks = [];
			snapshot.appointments = Array.from({ length: 8 }, (_, index) => ({
				...sample,
				id: crypto.randomUUID(),
				title: 'Testbesuch ' + (index + 1),
				start: tomorrow.toISOString(),
				end: new Date(+tomorrow + 3600000).toISOString(),
				partyId: null,
				assigneeId: null,
				kind: 'spitex',
				status: 'planned',
			}));
			localStorage.setItem(key, JSON.stringify(snapshot));
		});
		await page.reload();
		// One line for all eight, naming the first ones, instead of a row per visit.
		const visits = page.getByRole('link', { name: /^Einsätze ohne Zuteilung: 8/ });
		await expect(visits).toHaveCount(1);
		await expect(visits).toContainText('Testbesuch 1');
		await visits.click();
		await expect(page).toHaveURL(/#\/calendar\?view=team/);
	},
);
async function openVisitNeed(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/clients');
	await page.locator('tbody tr').first().click();
	const section = page.getByRole('region', { name: 'Einsatzplanung', exact: true });
	await section.getByRole('button', { name: 'Einsatz planen', exact: true }).click();
	return section;
}

test(
	'creates a single visit without a recurring need after turning repetition off',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		const section = await openVisitNeed(page);
		await section.getByLabel('Tätigkeit').fill('Einmaliger Besuch');
		const repeat = section.getByRole('switch', { name: 'Wiederholen' });
		await expect(repeat).not.toBeChecked();
		await expect(section.getByLabel('Abstand')).toHaveCount(0);
		await expect(section.getByLabel('Planen bis')).toHaveCount(0);
		await expect(section.getByRole('status')).toHaveCount(0);
		await section.screenshot({ path: test.info().outputPath('single.png') });
		await repeat.press('Space');
		await section.getByLabel('Abstand').fill('0');
		await section.getByLabel('Abstand').blur();
		await expect(section.getByText(/Gib eine ganze Zahl/)).toBeVisible();
		await repeat.click();
		await expect(section.getByRole('group', { name: 'Wochentage' })).toHaveCount(0);
		await section.getByRole('button', { name: 'Offenen Einsatz anlegen' }).click();
		await expect(section.getByRole('button', { name: 'Einsatz planen' })).toBeVisible();
		await expect(section.getByRole('button', { name: 'Nächsten Zeitraum planen' })).toHaveCount(0);
		await page.goto('/#/spitex?date=2026-11-23');
		await expect(
			page.getByRole('grid', { name: /Offene Einsätze/ }).getByRole('button', { name: /Einmaliger Besuch/ }),
		).toHaveCount(1);
	},
);

test(
	'plans alternating weeks on Monday and Thursday and previews an eight-day interval',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		const section = await openVisitNeed(page);
		await section.getByLabel('Tätigkeit').fill('Bewegung');
		await section.getByRole('switch', { name: 'Wiederholen' }).click();
		const interval = section.getByLabel('Abstand');
		const thursday = section.getByRole('button', { name: 'Donnerstag' });
		await thursday.click();
		await interval.fill('2');
		const dates = () => section.locator('time').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('datetime')));
		await expect.poll(dates).toEqual(['2026-11-23', '2026-11-26', '2026-12-07', '2026-12-10']);
		await section.screenshot({ path: test.info().outputPath('fortnight.png') });
		await section.getByText('Tage', { exact: true }).click();
		await interval.fill('8');
		await expect.poll(dates).toEqual(['2026-11-23', '2026-12-01', '2026-12-09', '2026-12-17']);
		await section.screenshot({ path: test.info().outputPath('eight-days.png') });
		await section.getByText('Wochen', { exact: true }).click();
		await interval.fill('2');
		await expect(thursday).toHaveAttribute('aria-pressed', 'true');
		await section.getByRole('button', { name: '4 offene Einsätze anlegen' }).click();
		await expect(section.getByText(/Alle 2 Wochen/)).toBeVisible();
		await section.getByRole('button', { name: 'Nächsten Zeitraum planen' }).click();
		await expect(interval).toHaveValue('2');
		await expect.poll(dates).toEqual(['2026-12-21', '2026-12-24', '2027-01-04', '2027-01-07']);
	},
);

test(
	'previews every other day and continues after Sunday on Tuesday',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		const section = await openVisitNeed(page);
		await section.getByLabel('Tätigkeit').fill('Morgendliche Begleitung');
		await section.getByRole('switch', { name: 'Wiederholen' }).click();
		const alternate = section.getByText(/^Tage?$/);
		await alternate.click();
		await section.getByLabel('Abstand').fill('2');
		await expect(section.getByRole('group', { name: 'Wochentage' })).toHaveCount(0);
		await section.getByLabel('Planen bis').fill('2026-12-06');
		await expect(section.getByRole('button', { name: '7 offene Einsätze anlegen' })).toBeEnabled();
		await expect(section.locator('time')).toHaveCount(4);
		await section.getByLabel('Planen bis').fill('2026-11-29');
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(section.getByRole('button', { name: '4 offene Einsätze anlegen' })).toBeEnabled();
			await expect.poll(() => section.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
			await alternate.evaluate((el) => el.scrollIntoView({ block: 'center' }));
			await page.screenshot({ path: test.info().outputPath('alternate-' + width + '.png') });
			await section.getByRole('status').evaluate((el) => el.scrollIntoView({ block: 'center' }));
			await expect(section.getByRole('status')).toBeInViewport({ ratio: 1 });
		}
		await section.getByRole('button', { name: '4 offene Einsätze anlegen' }).click();
		await expect(section.getByText(/Alle 2 Tage · 09:00/)).toBeVisible();
		await section.getByRole('button', { name: 'Nächsten Zeitraum planen' }).click();
		await expect(section.getByLabel('Abstand')).toHaveValue('2');
		await expect(section.getByLabel('Planen ab')).toHaveValue('2026-12-01');
		await section.getByLabel('Planen bis').fill('2026-12-06');
		await section.getByRole('button', { name: '3 offene Einsätze anlegen' }).click();
		await expect(section.getByRole('button', { name: 'Nächsten Zeitraum planen' })).toBeVisible();
		await page.setViewportSize({ width: 1440, height: 900 });
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		const days = page.getByRole('group', { name: 'Woche', exact: true }).first().getByRole('button');
		for (const [week, monday] of ['2026-11-23', '2026-11-30'].entries()) {
			await page.goto('/#/spitex?date=' + monday);
			await expect(days.first()).toHaveText(week === 0 ? /^Mo 23/ : /^Mo 30/);
			for (let day = 0; day < 7; day++) {
				await days.nth(day).click();
				await expect(days.nth(day)).toHaveAttribute('aria-pressed', 'true');
				await expect(open.getByRole('button', { name: /Morgendliche Begleitung/ })).toHaveCount(
					(week * 7 + day) % 2 === 0 ? 1 : 0,
				);
			}
		}
	},
);

test(
	'plans a recurring client activity and checks the phone form',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		const section = await openVisitNeed(page);
		await section.getByLabel('Tätigkeit').fill('Einkauf begleiten');
		await section.getByRole('switch', { name: 'Wiederholen' }).click();
		await section.getByLabel('Planen bis').fill('2026-11-29');
		await page.setViewportSize({ width: 320, height: 844 });
		const dayButtons = section.getByRole('group', { name: 'Wochentage' }).getByRole('button');
		await expect(dayButtons).toHaveCount(7);
		await expect
			.poll(() =>
				dayButtons.evaluateAll((buttons) => Math.min(...buttons.map((button) => button.getBoundingClientRect().width))),
			)
			.toBeGreaterThanOrEqual(30);
		await expect
			.poll(() =>
				dayButtons.evaluateAll((buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().top)).size),
			)
			.toBe(1);
		await section.getByText('Notizen und Ankunftsfenster').click();
		await section.getByLabel('Notizen').fill('Gemeinsam die Einkaufsliste mitnehmen.');
		for (const width of [1440, 390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(section.getByRole('button', { name: '1 offenen Einsatz anlegen' })).toBeEnabled();
			await expect
				.poll(() =>
					section.evaluate((el) =>
						[el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - innerWidth].every(
							(excess) => excess <= 1,
						),
					),
				)
				.toBe(true);
			await section.screenshot({ path: test.info().outputPath('visit-need-' + width + '.png') });
		}
		await section.getByRole('button', { name: '1 offenen Einsatz anlegen' }).click();
		await expect(section.getByText('Einkauf begleiten', { exact: true })).toBeVisible();
		await section.getByRole('button', { name: 'Nächsten Zeitraum planen' }).click();
		await expect(section.getByLabel('Planen ab')).toHaveValue('2026-11-30');
		const clientName = (await page.title()).split(' · ')[0];
		// The plan as a time grid: a phone lists the visits per person instead.
		await page.setViewportSize({ width: 1440, height: 844 });
		await page.goto('/#/spitex?date=2026-11-23');
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		// The open visit is listed by the client first; the activity follows as detail.
		await expect(
			open.getByRole('button', { name: new RegExp(`^\\d\\d:\\d\\d–\\d\\d:\\d\\d ${clientName}, Einkauf begleiten`) }),
		).toBeVisible();
	},
);
test(
	'guides optional visit details and keeps the mobile save action visible',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		await page.getByRole('button', { name: 'Neuer Einsatz', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: 'Neuer Termin' });
		await expect(dialog.locator('#a-contact')).toHaveText('Klient zuordnen');
		await expect(dialog.locator('#a-window-from')).toHaveCount(0);
		await expect(dialog.locator('#a-notes')).toHaveCount(0);
		await dialog.locator('#a-title').fill('Begleitung');
		await dialog.getByRole('button', { name: 'Notiz ergänzen' }).click();
		await dialog.locator('#a-notes').fill('Treffpunkt am Empfang');
		await dialog.getByRole('button', { name: 'Ankunftsfenster ergänzen' }).click();
		await dialog.locator('#a-window-from').fill('07:30');
		const save = dialog.getByRole('button', { name: 'Speichern' });
		await save.click();
		await expect(dialog.locator('#a-window-to')).toBeFocused();
		await expect(dialog.getByText('Späteste Ankunft eingeben.')).toBeVisible();
		await dialog.locator('#a-window-to').fill('08:30');
		const kind = dialog.getByRole('group', { name: 'Art' });
		await kind.getByText('Besprechung', { exact: true }).click();
		await expect(dialog.locator('#a-window-from')).toHaveCount(0);
		await save.click();
		const confirmation = page.getByRole('dialog', { name: 'Terminart ändern?' });
		await expect(confirmation).toContainText('Ankunftsfenster');
		await confirmation.getByRole('button', { name: 'Abbrechen' }).click();
		await kind.getByText('Einsatz', { exact: true }).click();
		await expect(kind.getByRole('radio', { name: 'Einsatz' })).toBeChecked();
		await expect(dialog.locator('#a-window-from')).toHaveValue('07:30');
		await expect(dialog.locator('#a-notes')).toHaveValue('Treffpunkt am Empfang');
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(save).toBeInViewport({ ratio: 1 });
		}
		await save.click();
		await expect(dialog).toBeHidden();
	},
);

test(
	'plans a visit with one click per choice: service, activity, duration, address and assignment',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		await page.getByRole('button', { name: 'Neuer Einsatz', exact: true }).click();
		const dialog = page.getByRole('dialog', { name: 'Neuer Termin' });
		await expect(dialog.getByRole('group', { name: 'Art' }).getByRole('radio', { name: 'Einsatz' })).toBeChecked();
		await expect(dialog.locator('#a-status')).toContainText('Geplant');

		// The client brings the care address along as the location.
		await dialog.locator('#a-contact').click();
		await page.getByRole('option').nth(1).click();
		const location = dialog.getByRole('button', { name: /^Ort ändern: / });
		await expect(location).toContainText('Klientenadresse');

		// The service is one click; its usual activities fill the field.
		const service = dialog.getByRole('group', { name: 'Leistung' });
		await service.getByText('Grundpflege', { exact: true }).click();
		await expect(service.getByRole('radio', { name: 'Grundpflege' })).toBeChecked();
		// The usual activities appear once the field is in use.
		await dialog.getByLabel('Tätigkeit', { exact: true }).focus();
		await dialog.getByRole('button', { name: 'Morgenpflege übernehmen' }).click();
		await dialog.getByRole('button', { name: 'Mobilisation übernehmen' }).click();
		await expect(dialog.getByLabel('Tätigkeit', { exact: true })).toHaveValue('Morgenpflege, Mobilisation');

		// A quick duration sets the end; a new start keeps the duration.
		await dialog.locator('#a-start').fill('08:30');
		await dialog.getByRole('group', { name: 'Dauer' }).getByRole('radio', { name: '45 Min.' }).click();
		await expect(dialog.locator('#a-end')).toHaveValue('09:15');
		await dialog.locator('#a-start').fill('10:00');
		await dialog.locator('#a-start').blur();
		await expect(dialog.locator('#a-end')).toHaveValue('10:45');
		await expect(dialog.getByRole('group', { name: 'Dauer' }).getByRole('radio', { name: '45 Min.' })).toBeChecked();

		await dialog.locator('#a-assignee').click();
		await page.getByRole('option').first().click();
		await dialog.getByRole('button', { name: 'Mir zuweisen' }).click();
		await expect(dialog.locator('#a-assignee')).toContainText('Besi Morina');
		await expect(dialog.getByRole('button', { name: 'Mir zuweisen' })).toHaveCount(0);
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(dialog).toBeHidden();
	},
);

for (const width of [390, 1440]) {
	test(
		`finds staff by a typo in the appointment picker at ${width}px`,
		{ tag: '@calendar' },
		async ({ page }, testInfo) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.getByRole('button', { name: 'Neuer Termin' }).click();
			const trigger = page.locator('#a-assignee');
			await trigger.click();
			const input = page.getByRole('combobox', { name: 'Suchen', exact: true });
			await input.fill('morian bes');
			const result = page.getByRole('option', { name: 'Besi Morina' });
			await expect(result).toBeVisible();
			const box = await result.boundingBox();
			expect(box!.x).toBeGreaterThanOrEqual(0);
			expect(box!.x + box!.width).toBeLessThanOrEqual(width);
			await testInfo.attach('picker', { body: await page.screenshot(), contentType: 'image/png' });
			await result.click();
			await expect(trigger).toContainText('Besi Morina');
		},
	);
}

test(
	'prints the Spitex plan as PDF and exports it to Excel, by layout, period and people',
	{ tag: '@spitex' },
	async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
		await page.getByRole('menuitem', { name: 'Drucken / Exportieren' }).click();
		const dialog = page.getByRole('dialog', { name: 'Drucken / Exportieren' });
		await dialog.getByRole('radio', { name: /^Team-Raster/ }).click();
		await expect(dialog.getByRole('radio', { name: /^Team-Raster/ })).toHaveAttribute('aria-checked', 'true');
		await dialog.getByRole('button', { name: 'Woche' }).click();
		await expect(dialog.getByText(/^KW \d+ · /)).toBeVisible();
		const pdf = page.waitForEvent('download');
		await dialog.getByRole('button', { name: 'PDF herunterladen' }).click();
		const file = await pdf;
		expect(file.suggestedFilename()).toMatch(/^Team-Raster \d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/);
		const bytes = await (await import('node:fs/promises')).readFile((await file.path())!);
		expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe('%PDF-1.7');
		await file.saveAs(testInfo.outputPath('raster.pdf'));

		// Only some people, the hours of the month, as Excel.
		await dialog.getByRole('radio', { name: /^Stundenauswertung/ }).click();
		await dialog.getByRole('button', { name: 'Monat' }).click();
		await dialog.getByRole('checkbox', { name: /Alle Mitarbeitenden/ }).click();
		await expect(dialog.getByRole('button', { name: 'Excel herunterladen' })).toBeDisabled();
		await dialog.getByRole('checkbox', { name: 'Fatma Yilmaz' }).click();
		const excel = page.waitForEvent('download');
		await dialog.getByRole('button', { name: 'Excel herunterladen' }).click();
		expect((await excel).suggestedFilename()).toMatch(/^Stundenauswertung \d{4}-\d{2}-01_\d{4}-\d{2}-\d{2}\.xlsx$/);
		await (await excel).saveAs(testInfo.outputPath('stunden.xlsx'));
		const tour = page.waitForEvent('download');
		await dialog.getByRole('radio', { name: /^Tourenplan/ }).click();
		await dialog.getByRole('button', { name: 'PDF herunterladen' }).click();
		await (await tour).saveAs(testInfo.outputPath('tour.pdf'));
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

test('keeps global search results and dismissal inside a short viewport', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 844, height: 390 });
	await expect(page.getByRole('main')).toHaveCount(1);
	await expect(page.getByRole('button', { name: /Suchen & Aktionen/ })).toHaveAttribute(
		'aria-keyshortcuts',
		/Control\+K/,
	);
	await page.keyboard.press('Control+k');
	const dialog = page.getByRole('dialog', { name: 'Befehle und Suche' });
	const last = dialog.getByRole('option').last();
	await expect(last).toBeAttached();
	await last.scrollIntoViewIfNeeded();
	const bounds = (await dialog.boundingBox())!;
	const result = (await last.boundingBox())!;
	expect(bounds.y).toBeGreaterThanOrEqual(0);
	expect(bounds.y + bounds.height).toBeLessThanOrEqual(390);
	expect(result.y + result.height).toBeLessThanOrEqual(bounds.y + bounds.height);
	await dialog.getByRole('button', { name: 'Schliessen' }).click();
	await expect(dialog).toBeHidden();
});

test('explains where to get help when a support mailbox is unconfigured', { tag: '@shell' }, async ({ page }) => {
	test.skip(!!process.env.VITE_SUPPORT_EMAIL, 'Exercises the default deployment without a public support mailbox');
	await signIn(page);
	await page.goto('/#/help');
	await expect(page.getByText('Bei Fragen wende dich an die Administration deines Arbeitsbereichs.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Senden', exact: true })).toHaveCount(0);
});

test(
	'edits employment-scoped contact details and international addresses at 1440 px',
	{ tag: '@contacts' },
	async ({ page }, info) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await employmentEntryFlow(page, info);
	},
);

test.describe('öffentlicher Einstieg', () => {
	test.use({ serviceWorkers: 'block' });

	test(
		'the workspace path opens sign-in and can be reloaded on www',
		{ tag: ['@auth', '@shell'] },
		async ({ page, baseURL }) => {
			// Exercise the hash router on the production hostname with the mock backend.
			await page.route('https://www.clinks.ch/**', async (route) => {
				const url = new URL(route.request().url());
				const path = url.pathname === '/workspace' ? '/' : url.pathname;
				await route.fulfill({ response: await route.fetch({ url: new URL(path + url.search, baseURL).href }) });
			});
			try {
				await page.goto('https://www.clinks.ch/workspace#/');
				await expect(page).toHaveURL('https://www.clinks.ch/workspace#/login');
				await page.reload();
				await expect(page.getByLabel('E-Mail-Adresse', { exact: true })).toBeVisible();
			} finally {
				// Finish in-flight asset requests before Playwright closes the page.
				await page.unrouteAll({ behavior: 'wait' });
			}
		},
	);
});

test('discards a recurring visit preview when cancelled', { tag: ['@calendar', '@spitex'] }, async ({ page }) => {
	const section = await openVisitNeed(page);
	await section.getByLabel('Tätigkeit').fill('Entwurf');
	const repeat = section.getByRole('switch', { name: 'Wiederholen' });
	await repeat.click();
	await expect(section.getByRole('status')).toBeVisible();
	await section.getByRole('button', { name: 'Abbrechen' }).click();
	await section.getByRole('button', { name: 'Einsatz planen', exact: true }).click();
	await expect(repeat).not.toBeChecked();
	await expect(section.getByLabel('Abstand')).toHaveCount(0);
	await expect(section.getByLabel('Tätigkeit')).not.toHaveValue('Entwurf');
});

test(
	'a phone shows the invoice summary before the unchanged document and opens payment',
	{ tag: '@finance' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/finance');
		await page.getByRole('button', { name: 'Anzeigen', exact: true }).click();
		await page.getByRole('table').getByRole('link').first().click();
		const summary = page
			.getByRole('heading', { name: 'Übersicht', exact: true })
			.locator('xpath=ancestor::*[@data-slot="card"]');
		await expect(summary.getByRole('link')).toBeVisible();
		await expect(summary.locator('time')).toHaveAttribute('datetime', /^\d{4}-/);
		await expect(summary.getByText('Offen', { exact: true })).toBeVisible();
		const document = page.locator('.invoice-document');
		await expect(document).toBeVisible();
		expect((await summary.boundingBox())!.y).toBeLessThan((await document.boundingBox())!.y);
		await page.getByRole('button', { name: 'Zahlung erfassen', exact: true }).click();
		await expect(
			page.getByRole('dialog', { name: 'Zahlung erfassen' }).getByLabel('Zahlungsbetrag (CHF)'),
		).toBeVisible();
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Senden', exact: true }).click();
		await expect(page.getByRole('dialog')).toBeVisible();
	},
);
