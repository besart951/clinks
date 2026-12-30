import { expect, test } from '@playwright/test';
import { addContactField, signIn } from '../helpers.ts';

export function contactsTests() {
	for (const width of [1440, 390]) {
		test(`filters the contacts behind one «Filter» button at ${width}px`, { tag: '@contacts' }, async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/contacts');
			const rows = page.locator('tbody tr');
			await expect(rows.first()).toBeVisible();
			const all = await rows.count();
			// Only the search and the button are in the bar; the filters open together.
			await expect(page.getByRole('combobox', { name: 'Art' })).toHaveCount(0);
			await page.getByRole('button', { name: 'Filter', exact: true }).click();
			const panel =
				width < 640 ? page.getByRole('dialog', { name: 'Filter' }) : page.locator('[data-slot="popover-content"]');
			await panel.getByRole('combobox', { name: 'Art' }).click();
			await page.getByRole('option', { name: 'Firma' }).click();
			await expect(page.getByRole('button', { name: 'Filter, 1 aktiv' })).toBeVisible();
			await expect.poll(() => rows.count()).toBeLessThan(all);
			await panel.getByRole('button', { name: 'Filter zurücksetzen' }).click();
			await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeVisible();
			await expect.poll(() => rows.count()).toBe(all);
		});
	}

	test('guides phone numbers and amounts while typing', { tag: ['@contacts', '@finance'] }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts');
		await page.locator('tbody tr').first().getByRole('link').first().click();
		const points = page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) });
		await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
		const point = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
		await point.getByRole('combobox', { name: 'Kanal' }).click();
		await page.getByRole('option', { name: 'Telefon', exact: true }).click();
		const number = point.getByRole('textbox', { name: 'Telefon' });
		await number.fill('079 123 45 67');
		await number.blur();
		await expect(number).toHaveValue('+41 79 123 45 67');
		// A foreign number chooses its own country.
		await number.fill('0049 30 1234567');
		await number.blur();
		await expect(number).toHaveValue('+49 301234567');
		await expect(point.getByRole('combobox', { name: 'Ländervorwahl' })).toHaveText('+49');
		await page.keyboard.press('Escape');

		await page.goto('/#/finance/expenses');
		await page.getByRole('button', { name: 'Neue Ausgabe' }).click();
		const amount = page.getByRole('dialog').getByLabel('Betrag inkl. MWST (CHF)');
		await amount.fill('1234,5');
		await amount.blur();
		await expect(amount).toHaveValue('1’234.50');
	});

	for (const width of [1440, 390]) {
		test(
			`enters an AHV number inline with the grouping and check digit of the form at ${width}px`,
			{ tag: ['@physio', '@contacts'] },
			async ({ page }) => {
				await signIn(page);
				await page.goto('/#/physio');
				await page.getByRole('table').getByRole('link').first().click();
				await expect(page).toHaveURL(/#\/physio\/[0-9a-f-]+$/);
				await page.setViewportSize({ width, height: 844 });
				const fields = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
				await fields.getByRole('button', { name: 'Feld hinzufügen' }).click();
				await page.getByRole('menuitem', { name: 'AHV-Nr.' }).click();
				const input = fields.getByRole('textbox', { name: 'AHV-Nr.' });
				await expect(input).toHaveAttribute('inputmode', 'numeric');
				// Grouped while typing, like `AhvInput`; a wrong check digit is caught before saving.
				await input.pressSequentially('7561234567890');
				await expect(input).toHaveValue('756.1234.5678.90');
				await input.press('Enter');
				await expect(fields.getByRole('alert')).toContainText('Prüfziffer');
				await input.press('Backspace');
				await input.pressSequentially('7');
				await expect(input).toHaveValue('756.1234.5678.97');
				await input.press('Enter');
				await expect(input).toHaveCount(0);
				await fields.getByRole('button', { name: 'Anzeigen' }).click();
				await expect(fields.getByRole('button', { name: '756.1234.5678.97' })).toBeVisible();
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`suggests the place from the postal code and points out an unknown one at ${width}px`,
			{ tag: '@contacts' },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/contacts?new=1');
				await addContactField(page, 'Adresse');
				const zip = page.getByRole('textbox', { name: 'PLZ' });
				const city = page.getByRole('textbox', { name: 'Ort' });
				await expect(zip).toHaveAttribute('inputmode', 'numeric');
				await zip.fill('2502');
				await expect(city).toHaveValue('Biel/Bienne');
				// Several places: the suggested one gives way and the person chooses.
				await zip.fill('3900');
				await expect(city).toHaveValue('');
				const places = page.getByRole('group', { name: 'Orte zu 3900' });
				await places.getByRole('button', { name: 'Brig', exact: true }).click();
				await expect(city).toHaveValue('Brig');
				await expect(places).toHaveCount(0);
				// An unknown code is pointed out once the field is left, not while typing.
				await zip.fill('9999');
				await expect(page.getByText('Zu PLZ 9999 ist kein Ort verzeichnet. Bitte prüfen.')).toHaveCount(0);
				await zip.blur();
				await expect(page.getByText('Zu PLZ 9999 ist kein Ort verzeichnet. Bitte prüfen.')).toBeVisible();
				await expect(zip).toHaveAccessibleDescription(/kein Ort verzeichnet/);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`flags a field only after it was filled in, says how to fix it and announces it at ${width}px`,
			{ tag: ['@contacts', '@shell'] },
			async ({ page }) => {
				await signIn(page);
				await page.goto('/#/contacts');
				await page.locator('tbody tr').first().getByRole('link').first().click();
				await page.setViewportSize({ width, height: 844 });
				const points = page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) });
				await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
				const point = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
				await point.getByRole('combobox', { name: 'Kanal' }).click();
				await page.getByRole('option', { name: 'E-Mail', exact: true }).click();
				const value = point.getByRole('textbox', { name: 'E-Mail' });
				// Opened: the required field is empty, but not an error yet.
				await expect(value).toHaveAttribute('aria-invalid', 'false');
				await expect(point.getByText('Pflichtfeld – bitte ausfüllen.')).toHaveCount(0);
				await value.fill('dora@');
				await expect(value).toHaveAttribute('aria-invalid', 'false');
				await value.blur();
				await expect(value).toHaveAttribute('aria-invalid', 'true');
				const error = point.getByText('Keine gültige E-Mail-Adresse. Format: name@beispiel.ch');
				await expect(error).toBeVisible();
				await expect(value).toHaveAccessibleDescription(/Keine gültige E-Mail-Adresse/);
				await expect(page.locator('.sr-only[aria-live="polite"]')).toHaveText(
					'E-Mail: Keine gültige E-Mail-Adresse. Format: name@beispiel.ch',
				);
				// Fixed: the error goes while typing.
				await value.fill('dora@example.ch');
				await expect(error).toHaveCount(0);
				await expect(value).toHaveAttribute('aria-invalid', 'false');
				await expect(value).not.toHaveAccessibleDescription(/Keine gültige/);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`shows values as text where the role may not change them and keeps one's own role at ${width}px`,
			{ tag: ['@contacts', '@settings', '@auth'] },
			async ({ page, browser }) => {
				await page.setViewportSize({ width, height: 844 });
				// Accounting may read contacts, not change them: no edit affordance at all.
				await signIn(page, 'jonas.keller@stille.ch');
				await page.goto('/#/contacts');
				await page.locator('tbody tr').first().getByRole('link').first().click();
				const master = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
				await expect(master.getByText('Vorname')).toBeVisible();
				await expect(master.getByTitle('Klicken zum Bearbeiten')).toHaveCount(0);
				await expect(master.getByRole('button', { name: 'Feld hinzufügen' })).toHaveCount(0);
				// An administrator changes others' roles, not their own (a second browser: the phone has no account menu).
				const admin = await browser.newPage({ viewport: { width, height: 844 } });
				await signIn(admin);
				await admin.goto('/#/settings/team');
				const own = admin.getByRole('row').filter({ hasText: 'Besi Morina' });
				await expect(own.getByRole('combobox', { name: 'Rolle' })).toHaveCount(0);
				await own.getByRole('button', { name: 'Warum «Administrator» nicht änderbar ist' }).click();
				// The workload beside it is locked for the same reason; only the opened tip is visible.
				await expect(
					admin.getByText('Die eigene Rolle und Sollzeit legt eine andere Person').locator('visible=true'),
				).toBeVisible();
				const other = admin.getByRole('row').filter({ hasText: 'Sandra Roth' });
				await expect(other.getByRole('combobox', { name: 'Rolle' })).toBeVisible();
				await admin.close();
			},
		);
	}

	for (const width of [390, 1440]) {
		test(
			'returns to contacts after confirmed deletion and restores the edited contact at ' + width,
			{ tag: '@contacts' },
			async ({ page }) => {
				await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
				await signIn(page);
				await page.goto('/#/contacts?new=1');
				const create = page.getByRole('dialog', { name: 'Neuer Kontakt' });
				await create.getByLabel('Vorname').fill('Clara');
				await create.getByLabel('Nachname').fill('Testaare');
				await create.getByRole('button', { name: 'Speichern' }).click();
				await page.getByRole('button', { name: 'Testaare', exact: true }).click();
				const last = page.getByRole('textbox', { name: 'Nachname' });
				await last.fill('Testreuss');
				await last.press('Enter');
				const name = 'Clara Testreuss';
				await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
				await page.getByRole('button', { name: 'Weitere Aktionen', exact: true }).click();
				await page.getByRole('menuitem', { name: 'Löschen' }).click();
				const dialog = page.getByRole('dialog', { name: 'Kontakt «Clara Testreuss» löschen?' });
				await dialog.getByRole('button', { name: 'Löschen' }).click();
				await expect(page).toHaveURL(/#\/contacts$/);
				await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(0);
				const toast = page.getByRole('listitem').filter({ hasText: 'Kontakt «Clara Testreuss» gelöscht' });
				await toast.getByRole('button', { name: 'Rückgängig' }).click();
				await expect(page.getByRole('link', { name }).first()).toBeVisible();
			},
		);
	}
}
