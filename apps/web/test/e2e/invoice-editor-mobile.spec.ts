import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'invoice suggestions expand without changing free input or discarding a draft',
	{ tag: ['@finance', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/finance/invoices/new');
		const panel = page.getByRole('complementary', { name: 'Angaben zur Rechnung' });
		const btn = (name: string) => page.getByRole('button', { name, exact: true });
		const items = panel.getByRole('list', { name: 'Vorschläge' }).getByRole('button');
		await expect(items).toHaveCount(2);
		const more = panel.getByRole('button', { name: /Weitere Vorschläge/ });
		await more.focus();
		await page.keyboard.press('Enter');
		await expect(more).toHaveCount(0);
		const all = await items.allTextContents();
		expect(new Set(all).size).toBe(all.length);
		expect(all.length).toBeGreaterThan(3);
		await btn('Weniger Vorschläge').click();
		await panel.getByRole('combobox').first().click();
		await page.getByRole('option').nth(1).click();
		const description = panel.getByLabel('Beschreibung').first();
		await description.fill('Individuelle Beratung');
		await panel.getByLabel('Preis CHF').first().fill('89.50');
		await btn('Leistungszeitraum bearbeiten').click();
		await page.locator('#inv-from').fill('2026-11-20');
		await page.locator('#inv-to').fill('2026-11-19');
		await btn('Entwurf').click();
		await expect(panel.getByText('Das Ende liegt vor dem Beginn.')).toBeVisible();
		await page.locator('#inv-to').fill('2026-11-21');
		await btn('Entwurf').click();
		await page.getByRole('link', { name: 'Bearbeiten', exact: true }).click();
		await expect(description).toHaveValue('Individuelle Beratung');
		await description.fill('Weitere Beratung');
		await page.getByRole('link', { name: 'Rechnungen', exact: true }).first().click();
		await expect(page.getByRole('dialog', { name: 'Änderungen verwerfen?' })).toBeVisible();
		await btn('Abbrechen').click();
		await expect(description).toHaveValue('Weitere Beratung');
	},
);
