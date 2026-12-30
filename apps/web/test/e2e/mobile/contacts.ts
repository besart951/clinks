import { employmentEntryFlow } from '../employment-entries.ts';
import { expect, test, type Locator } from '@playwright/test';
import { addContactField, addContactSection, signIn } from '../helpers.ts';

export function contactsTests() {
	test(
		'edits contact points and addresses on a phone: forms and row menu stay inside the screen',
		{ tag: '@contacts' },
		async ({ browser }) => {
			const context = await browser.newContext({
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			});
			const page = await context.newPage();
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			await page.getByLabel('Vorname').fill('Maximiliane-Henriette');
			await page.getByLabel('Nachname').fill('von Wattenwyl-Hoffmannsthal');
			await addContactField(page, 'E-Mail');
			await page
				.getByRole('textbox', { name: 'E-Mail' })
				.fill('maximiliane.henriette.von.wattenwyl@hoffmannsthal-treuhand.example.ch');
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByRole('heading', { level: 1 })).toContainText('Maximiliane-Henriette');
			/** Every control of `scope` lies inside the screen, left to right. */
			const inside = async (scope: Locator) => {
				const width = page.viewportSize()!.width;
				for (const control of await scope.locator('input, button, [role="combobox"], [role="menuitem"]').all()) {
					const box = (await control.boundingBox())!;
					expect(box.x).toBeGreaterThanOrEqual(0);
					expect(box.x + box.width).toBeLessThanOrEqual(width);
				}
			};

			// The form of a contact point, also with its error, at 390 and 320 px.
			await page.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).tap();
			const form = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
			await form.getByRole('textbox', { name: 'E-Mail' }).fill('keine-adresse');
			await form.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
			await expect(form.getByText('Bitte gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
			await inside(form);
			await page.setViewportSize({ width: 320, height: 700 });
			await inside(form);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
			await page.setViewportSize({ width: 390, height: 844 });
			await form.getByRole('combobox', { name: 'Kontext' }).tap();
			await page.getByRole('option', { name: 'Rechnung' }).tap();
			await form.getByRole('textbox', { name: 'E-Mail' }).fill('buchhaltung@hoffmannsthal-treuhand.example.ch');
			await form.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
			const row = page.getByRole('listitem').filter({ hasText: 'buchhaltung@hoffmannsthal-treuhand.example.ch' });
			await expect(row).toContainText('E-Mail · Rechnung');

			// A long address wraps beside the row's menu; the menu opens inside the screen.
			const actions = page.getByRole('button', { name: /^Aktionen für maximiliane/ });
			await inside(page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) }));
			await actions.tap();
			const menu = page.getByRole('menu');
			await expect(menu.getByRole('menuitem', { name: 'Bearbeiten' })).toBeVisible();
			await expect(menu.getByRole('menuitem', { name: 'Entfernen' })).toBeVisible();
			await inside(menu);
			await page.keyboard.press('Escape');

			// The form of an address.
			await addContactSection(page, 'Adresse');
			const address = page.getByRole('form', { name: 'Adresse hinzufügen' });
			await address.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
			await expect(address.getByText('Bitte mindestens Strasse, PLZ oder Ort angeben.')).toBeVisible();
			await inside(address);
			await address.getByLabel('Strasse').fill('Obere Hauptstrasse 127a');
			await address.getByLabel('PLZ').fill('2502');
			await address.getByLabel('Ort').fill('Biel/Bienne');
			await address.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
			await expect(
				page.getByRole('listitem').filter({ hasText: 'Obere Hauptstrasse 127a, 2502 Biel/Bienne' }),
			).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
			await context.close();
		},
	);

	test(
		'edits employment-scoped contact details and international addresses at 390 px',
		{ tag: '@contacts' },
		async ({ page }, info) => {
			await page.setViewportSize({ width: 390, height: 844 });
			await signIn(page);
			await employmentEntryFlow(page, info);
		},
	);

	test(
		'edits employment-scoped contact details and international addresses at 320 px',
		{ tag: '@contacts' },
		async ({ page }, info) => {
			await page.setViewportSize({ width: 320, height: 700 });
			await signIn(page);
			await employmentEntryFlow(page, info);
		},
	);
}
