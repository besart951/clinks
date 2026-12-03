import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { addContactSection } from './helpers.ts';

const employer = 'Internationales Zentrum für Physiotherapie und interdisziplinäre Rehabilitation';
const email = 'direktwahl@example.ch';

async function addField(page: Page, form: Locator, label: string) {
	await form.getByRole('button', { name: 'Feld hinzufügen' }).click();
	await page.getByRole('menuitem', { name: label, exact: true }).click();
}

async function checkLayout(page: Page, form: Locator, info: TestInfo, name: string) {
	const width = page.viewportSize()!.width;
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	for (const control of await form.locator('input, button').all()) {
		const box = await control.boundingBox();
		if (box) {
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, (await control.getAttribute('id')) ?? (await control.innerText())).toBeLessThanOrEqual(
				width + 1,
			);
		}
	}
	const path = info.outputPath(name + '.png');
	await form.screenshot({ path });
	await info.attach(name, { path, contentType: 'image/png' });
}

/** Exercises the same contact-page workflow against both the local mock and the synchronized API. */
export async function employmentEntryFlow(page: Page, info: TestInfo) {
	await page.goto('/#/contacts?new=1');
	await page.getByRole('tab', { name: 'Firma', exact: true }).click();
	await page.getByLabel('Firmenname', { exact: true }).fill(employer);
	await page.getByRole('button', { name: 'Speichern', exact: true }).click();
	await expect(page.getByRole('heading', { name: employer, exact: true })).toBeVisible();
	await page.goto('/#/contacts?new=1');
	await page.getByLabel('Vorname').fill('Mirjam');
	await page.getByLabel('Nachname').fill('Arbeitsort');
	await page.getByRole('button', { name: 'Speichern', exact: true }).click();
	await addContactSection(page, 'Arbeitsverhältnis');
	const job = page.getByRole('form', { name: 'Arbeitsverhältnis hinzufügen' });
	await job.getByRole('combobox', { name: 'Organisation' }).click();
	await page.getByPlaceholder('Kontakt suchen …').fill(employer);
	await page.getByRole('option', { name: employer }).click();
	await job.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
	await expect(job).toHaveCount(0);

	await addContactSection(page, 'Kontaktpunkt');
	const point = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
	await point.getByRole('combobox', { name: 'Kontext' }).click();
	await page.getByRole('option', { name: 'Geschäftlich' }).click();
	await addField(page, point, 'Arbeitsverhältnis');
	await point.getByRole('combobox', { name: 'Arbeitsverhältnis' }).click();
	await page.getByRole('option', { name: employer }).click();
	await addField(page, point, 'Bezeichnung');
	await point.getByLabel('Bezeichnung').fill('Direktwahl');
	await point.getByLabel('E-Mail').fill(email);
	await checkLayout(page, point, info, 'Kontaktpunkt');
	await point.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
	const row = page.getByRole('listitem').filter({ hasText: email });
	await expect(row).toContainText(employer);
	await expect(row).toContainText('Direktwahl');

	await addContactSection(page, 'Adresse');
	const address = page.getByRole('form', { name: 'Adresse hinzufügen' });
	await addField(page, address, 'Land');
	await address.getByRole('combobox', { name: 'Land' }).click();
	await page.getByRole('combobox', { name: 'Suchen', exact: true }).fill('GB');
	await page.getByRole('option', { name: /\(GB\)/ }).click();
	await addField(page, address, 'Adresszusatz');
	await address.getByLabel('Adresszusatz').fill('c/o Rehabilitation Administration and Postal Services');
	await address.getByLabel('Strasse', { exact: true }).fill('High Street');
	await address.getByLabel('PLZ', { exact: true }).fill('SW1A 2AA');
	await address.getByLabel('Ort', { exact: true }).fill('London');
	await checkLayout(page, address, info, 'Auslandsadresse');
	await address.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'SW1A 2AA London' })).toContainText('GB');
	await page.getByRole('button', { name: 'Aktionen für ' + employer }).click();
	await page.getByRole('menuitem', { name: 'Entfernen' }).click();
	await expect(row).toContainText('Direktwahl');
	await expect(row).not.toContainText(employer);
	await expect(row).not.toContainText('…');
}
