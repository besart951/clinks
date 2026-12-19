import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the demo workspace with completed visits.');
test.use({ timezoneId: 'Europe/Zurich' });
const label = 'Fehlende Leistungsnachweise';
const route = '/#/spitex/services';
async function month(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	await page.goto(route);
	return page.locator('details').filter({ hasText: label });
}

test(
	'updates the month on recording and removing a service and restores focus after the row disappears',
	{ tag: '@spitex' },
	async ({ page }) => {
		const gaps = await month(page);
		const summary = gaps.locator('summary');
		await summary.press('Enter');
		const entries = gaps.getByRole('listitem');
		await expect(entries.first()).toBeVisible();
		const count = await entries.count();
		await expect(summary).toHaveText(label + ' ' + count);
		await page.setViewportSize({ width: 390, height: 844 });
		const first = entries.first();
		await expect(first).toContainText('Abklärung und Beratung');
		const client = await first.locator('p').first().innerText();
		await first.getByRole('button', { name: /Leistungen erfassen/ }).click();
		const sheet = page.getByRole('dialog', { name: client });
		await expect(sheet.getByRole('combobox', { name: 'Kategorie' })).toContainText('Abklärung und Beratung');
		async function add() {
			await sheet.getByLabel('Tätigkeit').fill('Beratung');
			await sheet.getByRole('button', { name: 'Leistung hinzufügen' }).click();
			await expect(sheet.getByRole('checkbox', { name: /Beratung/ })).toBeChecked();
			await expect(summary).toHaveText(label + ' ' + (count - 1));
		}
		await add();
		await sheet.getByRole('checkbox', { name: /Beratung/ }).click();
		await expect(summary).toHaveText(label + ' ' + count);
		await add();
		await page.keyboard.press('Escape');
		await expect(summary).toBeFocused();
		await expect(entries).toHaveCount(count - 1);
		await page.reload();
		await expect(summary).toHaveText(label + ' ' + (count - 1));
		await page.getByRole('button', { name: 'Nächster Monat' }).click();
		await expect(summary).toHaveText(label + ' 0');
		await page.getByRole('button', { name: 'Vorheriger Monat' }).click();
		await expect(summary).toHaveText(label + ' ' + (count - 1));
	},
);

test('keeps closed visits visible for review without offering a write', { tag: '@spitex' }, async ({ page }) => {
	const gaps = await month(page);
	const summary = gaps.locator('summary');
	await summary.click();
	const name = await gaps.getByRole('listitem').first().locator('p').first().innerText();
	await page.evaluate((name) => {
		const key = 'clinks.workspace.database.v2';
		const data = JSON.parse(localStorage.getItem(key)!);
		const tenant = data.tenants.find((t: { name: string }) => t.name === 'Stille Spitex Seeland');
		const client = data.parties.find(
			(p: { tenantId: string; displayName: string }) => p.tenantId === tenant.id && p.displayName === name,
		);
		const closure = data.careMonths.find((c: { tenantId: string }) => c.tenantId === tenant.id);
		closure.month = '2026-11-01';
		closure.partyId = client.id;
		localStorage.setItem(key, JSON.stringify(data));
	}, name);
	await page.reload();
	await page.getByRole('radio', { name: 'Abgeschlossen' }).click();
	await summary.click();
	await expect(gaps.getByRole('listitem').first()).toContainText(name);
	await expect(gaps.getByRole('listitem').first()).toContainText('Abgeschlossen');
	await expect(gaps.getByRole('button')).toHaveCount(0);
	await page.getByRole('radio', { name: 'Offen', exact: true }).click();
	await expect(gaps).not.toContainText(name);
});

test(
	'keeps the count and visit details out of an own-visits session',
	{ tag: ['@spitex', '@auth'] },
	async ({ page }) => {
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		await page.goto(route);
		await expect(page.getByText('Kein Zugriff', { exact: true }).first()).toBeVisible();
		await expect(page.locator('summary').filter({ hasText: label })).toHaveCount(0);
		await expect(page.locator('summary').filter({ hasText: 'Einsätze ohne Pflegebericht' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /Leistungen erfassen/ })).toHaveCount(0);
	},
);
