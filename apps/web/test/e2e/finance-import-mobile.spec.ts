import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'bank suggestions fit a small phone and a failed import clears the previous success',
	{ tag: '@finance' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 844 });
		await page.goto('/#/finance/payments');
		const bankFile = page.getByLabel('Datei wählen', { exact: true });
		const name = 'KontoauszugNovember2026BankZahlungseingangAbgleich.xml';
		const runtimeErrors: Error[] = [];
		page.on('pageerror', (error) => runtimeErrors.push(error));
		const statement = {
			name,
			mimeType: 'application/xml',
			buffer: readFileSync(new URL('../../../../packages/domain/test/fixtures/camt054.xml', import.meta.url)),
		};
		await bankFile.setInputFiles(statement);
		await expect(bankFile).toHaveValue('');
		const list = page.getByRole('list', { name: 'Zuzuordnende Gutschriften' });
		await expect(list).toBeVisible();
		const result = page.getByRole('status').filter({ hasText: name });
		await expect(result).toBeVisible();
		await expect(page.getByRole('table').getByText(name)).toBeVisible();
		const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
		expect(await fits()).toBe(true);
		await list
			.getByRole('combobox', { name: /Andere Rechnung/ })
			.first()
			.click();
		await expect(page.getByRole('option').first()).toBeVisible();
		expect(await fits()).toBe(true);
		await page.keyboard.press('Escape');
		await bankFile.setInputFiles({
			name: 'invalid.xml',
			mimeType: 'application/xml',
			buffer: Buffer.from('<invalid/>'),
		});
		await expect(page.getByText(/Die Datei ist keine camt/).first()).toBeVisible();
		await expect(result).toHaveCount(0);
		await expect(bankFile).toHaveValue('');
		await expect(list).toBeVisible();
		await bankFile.setInputFiles(statement);
		await expect(result).toBeVisible();
		await expect(page.getByRole('table').getByText(name)).toHaveCount(1);
		expect(runtimeErrors).toEqual([]);
	},
);
test('expense form keeps negative amounts editable after a validation error', { tag: '@finance' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 844 });
	await page.goto('/#/finance/expenses');
	await page.getByRole('button', { name: 'Neue Ausgabe' }).click();
	const sheet = page.getByRole('dialog', { name: 'Neue Ausgabe' });
	await sheet.locator('#e-description').fill('Material');
	const amount = sheet.locator('#e-amount');
	await amount.fill('-20.50');
	await sheet.getByRole('button', { name: 'Speichern' }).click();
	await expect(sheet.getByText('Bitte gib eine positive Zahl ein.')).toBeVisible();
	await expect(amount).toBeFocused();
	await amount.fill('20.50');
	await sheet.getByRole('button', { name: 'Speichern' }).click();
	await expect(sheet).toBeHidden();
	await expect(
		page.getByRole('row').filter({ hasText: 'Material' }).filter({ hasText: '20.50' }).first(),
	).toBeVisible();
});
test('expense actions fit the table with either sidebar width', { tag: '@finance' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/finance/expenses');
	const table = page.getByRole('main').getByRole('table');
	const row = table.getByRole('row').filter({ hasText: 'Miete Praxisräume' }).first();
	const actions = row.getByRole('button', { name: 'Aktionen für «Miete Praxisräume»' });
	await expect(actions).toBeVisible();

	const checkWidth = async () => {
		await expect
			.poll(() => table.evaluate((element) => element.parentElement!.scrollWidth - element.parentElement!.clientWidth))
			.toBeLessThanOrEqual(1);
		await expect(actions).toBeInViewport({ ratio: 1 });
		await expect(row).toContainText('Miete Praxisräume');
	};
	await page.setViewportSize({ width: 768, height: 900 });
	await expect(page.getByRole('button', { name: 'Navigation einklappen' })).toBeVisible();
	await checkWidth();
	await expect(table.getByRole('columnheader', { name: 'Kategorie' })).toBeHidden();
	await expect(row.getByText('Miete', { exact: true }).filter({ visible: true })).toBeVisible();
	await actions.press('Enter');
	await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
	await expect(page.getByRole('dialog', { name: 'Ausgabe bearbeiten' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await page.getByRole('button', { name: 'Navigation einklappen' }).click();
	await expect(table.getByRole('columnheader', { name: 'Kategorie' })).toBeVisible();
	await checkWidth();
	await actions.click();
	await expect(page.getByRole('menuitem', { name: 'Bearbeiten' })).toBeInViewport();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Navigation ausklappen' }).click();
	await expect(table.getByRole('columnheader', { name: 'Kategorie' })).toBeHidden();
	for (const width of [820, 1024, 720, 390, 320]) {
		await page.setViewportSize({ width, height: 900 });
		await checkWidth();
	}
});
