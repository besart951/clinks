import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');

test(
	'shows the period’s revenue, receivables, utilization and overdue invoices',
	{ tag: '@insights' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('link', { name: 'Auswertungen' }).first().click();
		await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
		await expect(page.getByText('Umsatz verrechnet')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Offene Rechnungen nach Alter' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Auslastung pro Person' })).toBeVisible();

		// Another period moves the label; the year view still shows six bars.
		const label = page.locator('[aria-live="polite"]').first();
		const before = await label.textContent();
		await page.getByRole('button', { name: 'Vorheriger Zeitraum' }).click();
		await expect(label).not.toHaveText(before!);
		await page.getByRole('radio', { name: 'Jahr' }).click();
		await expect(page.getByRole('list', { name: 'Umsatz' }).getByRole('listitem')).toHaveCount(6);

		// An overdue invoice opens from the list.
		const overdue = page.getByRole('region', { name: 'Überfällig' });
		const first = overdue.getByRole('link').first();
		const number = (await first.textContent())!.trim();
		await first.click();
		await expect(page).toHaveURL(/#\/finance\/invoices\//);
		await expect(page.getByText(number).first()).toBeVisible();

		await page.setViewportSize({ width: 390, height: 844 });
		await page.goBack();
		await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	},
);
