import { expect, type Page } from '@playwright/test';

export async function openNewContact(page: Page) {
	await page.getByRole('main').locator('header').getByRole('button', { name: 'Neuer Kontakt', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Neuer Kontakt' }).getByLabel('Vorname')).toBeVisible();
}

export async function saveContact(page: Page, firstName: string, lastName: string) {
	await page.getByLabel('Vorname').fill(firstName);
	await page.getByLabel('Nachname').fill(lastName);
	await page.getByRole('button', { name: 'Speichern' }).click();
	await expect(page.getByRole('heading', { level: 1, name: `${firstName} ${lastName}` })).toBeVisible();
}
