import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { linkAttempts } from '@clinks/domain/invoicing';
import { qrReference } from '@clinks/domain/qr-bill';
import { signIn } from '../helpers.ts';

export function invoicesTests() {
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
		const code = bill.getByRole('img', { name: 'QR-Rechnung' });
		await expect(code).toBeVisible();
		await code.evaluate((image: HTMLImageElement) => image.decode());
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

	test(
		'sends a due reminder with its fee from the list of invoices to remind',
		{ tag: '@finance' },
		async ({ page }) => {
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
		},
	);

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
				new URL('../../../../../packages/domain/test/fixtures/camt054.xml', import.meta.url),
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
}
