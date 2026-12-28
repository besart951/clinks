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
		// The first two controls must already offer the practice's catalogue, even on a cold start.
		const first = await items.first().innerText();
		expect(first).toContain('7301');
		expect(first).toContain('54.25');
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
		await expect(panel.getByLabel('Preis CHF').first()).toHaveValue('89.50');
		await description.fill('Weitere Beratung');
		await page.getByRole('link', { name: 'Rechnungen', exact: true }).first().click();
		await expect(page.getByRole('dialog', { name: 'Änderungen verwerfen?' })).toBeVisible();
		await btn('Abbrechen').click();
		await expect(description).toHaveValue('Weitere Beratung');
	},
);

test('fits the same invoice sheet after rotating or resizing the preview', { tag: '@finance' }, async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await signIn(page);
	await page.goto('/#/finance/invoices/new');
	const details = page.getByRole('complementary', { name: 'Angaben zur Rechnung' });
	await details.getByRole('combobox').first().click();
	await page.getByRole('option').nth(1).click();
	const preview = page.locator('.invoice-document:visible');
	for (const width of [1440, 1024, 768, 390, 320, 720, 1024]) {
		await page.setViewportSize({ width, height: width === 720 ? 450 : 900 });
		if (width === 390) await page.getByRole('button', { name: 'Vorschau der Rechnung', exact: true }).click();
		await expect(preview).toHaveCount(1);
		await expect
			.poll(() =>
				preview.evaluate((sheet) => {
					const paper = sheet.getBoundingClientRect();
					const frame = sheet.parentElement!.getBoundingClientRect();
					return Math.max(Math.abs(paper.width - Math.min(794, frame.width)), Math.abs(paper.height - frame.height));
				}),
			)
			.toBeLessThan(2);
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
			.toBeLessThanOrEqual(0);
		if (width === 720) {
			const sheet = page.getByRole('dialog').getByRole('region', { name: 'Vorschau der Rechnung' });
			const close = page.getByRole('dialog').getByRole('button', { name: 'Schliessen', exact: true });
			await close.focus();
			await page.keyboard.press('Tab');
			await expect(sheet).toBeFocused();
			await page.keyboard.press('End');
			await expect.poll(() => sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
			await page.keyboard.press('Escape');
			await expect(page.getByRole('dialog', { name: 'Vorschau' })).toBeHidden();
		}
	}
	expect(errors).toEqual([]);
});
