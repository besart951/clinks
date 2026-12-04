import { expect, test } from '@playwright/test';
import { addContactField, signIn, switchAccount } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the demo workspace and its roles.');

for (const [width, height] of [
	[1440, 900],
	[390, 844],
	[320, 700],
]) {
	test(`edits role facets with progressive disclosure at ${width}px`, { tag: '@contacts' }, async ({ page }, info) => {
		await page.setViewportSize({ width, height });
		await signIn(page);
		if (width === 1440) {
			// The database allows a workspace account to be linked to exactly one employee at a time.
			await page.goto('/#/contacts');
			await page.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Nicole Weber');
			await page.getByRole('link', { name: 'Nicole Weber', exact: true }).click();
			const linked = page.getByRole('combobox', { name: 'Verknüpftes Konto' });
			await linked.hover();
			await page.getByRole('button', { name: 'Verknüpftes Konto entfernen' }).click();
			await expect(linked).toHaveCount(0);
		}
		await page.goto('/#/contacts?new=1');
		const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
		await form.getByLabel('Nachname').fill('Facettenprüfung');
		await addContactField(page, 'Rollen');
		for (const role of ['Mitarbeitende:r', 'Kostenträger', 'Zuweiser:in'])
			await form.getByRole('switch', { name: role }).click();
		await form.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { name: 'Facettenprüfung', exact: true })).toBeVisible();
		const url = page.url();
		const section = (name: string) => page.locator(`[id="section-contact.${name}"]`);
		async function add(name: string, label: string) {
			await section(name).getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: label, exact: true }).click();
			const input = section(name).getByLabel(label, { exact: true });
			await expect(input).toBeFocused();
			return input;
		}

		const account = await add('employee', 'Verknüpftes Konto');
		await account.click();
		const search = page.getByPlaceholder('Suchen');
		await search.fill('Nicloe');
		if (width === 1440) {
			await page.getByRole('option', { name: /Nicole Weber/ }).click();
			await expect(account).toHaveText('Nicole Weber');
		} else {
			await expect(page.getByText('Keine Treffer.', { exact: true })).toBeVisible();
			await page.keyboard.press('Escape');
		}
		const dept = await add('employee', 'Abteilung');
		const long = 'Ambulatorium'.repeat(16);
		await dept.fill(long);
		await dept.press('Enter');
		await expect(section('employee').getByText(long, { exact: true })).toBeVisible();
		const iban = await add('finance', 'IBAN');
		await iban.fill('CH00');
		await iban.press('Enter');
		await expect(iban).toHaveAttribute('aria-invalid', 'true');
		await expect(iban).toBeFocused();
		await expect(section('finance').getByRole('alert')).toContainText('CH- oder LI-IBAN');
		await iban.fill('CH93 0076 2011 6238 5295 7');
		await iban.press('Enter');
		await expect(section('finance').getByText('CH93 0076 2011 6238 5295 7', { exact: true })).toBeVisible();
		const institution = await add('referrer', 'Institution');
		await institution.fill('Praxis Linde');
		await institution.press('Enter');
		await expect(section('referrer').getByText('Praxis Linde', { exact: true })).toBeVisible();

		await section('finance').getByRole('button', { name: 'Feld hinzufügen' }).focus();
		await page.keyboard.press('Enter');
		const menu = page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: 'Debitorennummer' }) });
		await expect(menu).toBeVisible();
		const bounds = await menu.boundingBox();
		expect(bounds!.x).toBeGreaterThanOrEqual(0);
		expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
		await page.screenshot({ path: info.outputPath('facet-menu.png') });
		await page.keyboard.press('Escape');
		if (width === 1440) {
			await switchAccount(page, 'nicole.weber@stille.ch');
			await page.goto(url);
			await expect(section('employee').getByText(long, { exact: true })).toBeVisible();
			await expect(section('employee').getByRole('button', { name: 'Feld hinzufügen' })).toHaveCount(0);
			await expect(section('finance')).toHaveCount(0);
		}
	});
}
