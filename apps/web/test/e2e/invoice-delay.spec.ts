import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses synthetic balances on the demo.');
const tag = ['@finance', '@insights'];
async function bills(page: Page, route = '/finance') {
	await signIn(page);
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t) => t.name === 'Stille Physio')!;
		const bills = db.invoices.filter((r) => r.tenantId === id);
		const deadlines = [
			'2026-10-24',
			'2026-11-18',
			'2026-11-22',
			'2026-11-23',
			'2026-10-01',
			'2026-10-11',
			'2026-10-13',
			'2026-10-15',
			'2026-12-01',
			'2026-11-18',
		];
		const original = bills.find((row) => row.status === 'open' && row.kind !== 'credit_note') || bills[0];
		db.invoices = deadlines.map((dueDate, i) => ({
			...original,
			id: bills[i].id,
			partyId: bills[i].partyId,
			kind: i === 7 ? 'credit_note' : 'invoice',
			number: '2026-45' + String(i + 1).padStart(2, '0'),
			issueDate: '2026-09-18',
			dueDate,
			appointmentIds: [],
			lines: [{ description: 'Betreuung', quantity: 1, unitPrice: 10000, vatRate: 0 }],
			status: i === 5 ? 'draft' : i === 6 ? 'cancelled' : 'open',
			payments: i === 0 || i === 4 ? [{ amount: i === 0 ? 2500 : 10000, date: '2026-10-23' }] : [],
			reminders: [],
			reminderLevel: i === 9 ? 1 : 0,
		}));
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	await expect(page.getByText('Stille Physio').first()).toBeVisible();
	await page.goto('/#' + route);
	const table = page.getByRole('table', { name: 'Rechnungen' });
	await expect(table).toBeVisible();
	return table.locator('tbody tr');
}

for (const width of [1440, 390])
	test(
		'orders debts by days and retains the invoice selection after payment at ' + width,
		{ tag },
		async ({ page }) => {
			const rows = await bills(page);
			await page.setViewportSize({ width, height: 844 });
			await expect(rows).toHaveCount(10);
			const search = page.getByPlaceholder('Nummer oder Kontakt');
			await search.fill('2026-45');
			const stats = page.locator('.invoice-figures');
			await expect(stats).toContainText('CHF 375.00');
			await expect(stats).toContainText('CHF 575.00');
			const heading = page.getByRole('button', { name: 'Fällig · Verzug', exact: true });
			const choice = page.getByRole('combobox', { name: 'Rechnungen sortieren' });
			async function sort(longest: boolean) {
				if (width === 1440) {
					await expect(choice).toBeHidden();
					await heading.press('Enter');
					await expect(page.getByRole('columnheader', { name: 'Fällig · Verzug' })).toHaveAttribute(
						'aria-sort',
						longest ? 'descending' : 'ascending',
					);
				} else {
					await choice.click();
					await page
						.getByRole('option', { name: longest ? 'Längster Verzug zuerst' : 'Kürzester Verzug zuerst' })
						.click();
				}
			}
			await sort(true);
			await expect(rows.nth(0)).toContainText('2026-4501');
			await expect(rows.nth(0)).toContainText('30 Tage Verzug');
			await expect(rows.nth(1)).toContainText('2026-4502');
			await expect(rows.nth(2)).toContainText('2026-4510');
			await expect(rows.nth(3)).toContainText('1 Tag Verzug');
			await expect(rows.filter({ hasText: /Tage? Verzug/ })).toHaveCount(4);
			const credit = rows.filter({ hasText: '2026-4508' });
			await expect(credit).toContainText('Gutschrift');
			await expect(credit).not.toContainText(/Überfällig|Zur Mahnung/);
			await sort(false);
			await expect(rows.nth(0)).toContainText('2026-4503');
			await expect(rows.nth(3)).toContainText('2026-4501');
			await expect(rows.nth(4)).not.toContainText('Verzug');
			const first = rows.nth(3).getByRole('link');
			await first.press('Enter');
			await expect(page.getByRole('heading', { level: 1, name: /2026-4501/ })).toBeVisible();
			expect(page.url()).not.toContain('2026-45');
			await page.goBack();
			await expect(search).toHaveValue('2026-45');
			await expect(rows.nth(3)).toContainText('2026-4501');
			await first.click();
			await page.getByRole('button', { name: 'Zahlung erfassen', exact: true }).click();
			const dialog = page.getByRole('dialog', { name: 'Zahlung erfassen' });
			await expect(dialog.getByLabel('Zahlungsbetrag (CHF)')).toHaveValue('75.00');
			await dialog.getByRole('button', { name: 'Speichern' }).click();
			await expect(dialog).toBeHidden();
			await page.goBack();
			await expect(search).toHaveValue('2026-45');
			await expect(rows.nth(0)).toContainText('2026-4503');
			await expect(stats).toContainText('CHF 300.00');
			await expect(rows.filter({ hasText: '2026-4501' })).toContainText('Bezahlt');
			await page.goto('/#/insights');
			const overdue = page.getByRole('region', { name: 'Überfällig' });
			await expect(overdue.getByRole('link')).toHaveCount(3);
			await expect(overdue).not.toContainText('2026-4501');
			await expect(overdue.getByRole('link').first()).toContainText('2026-4502');
		},
	);

test('keeps the late filter and search on return and updates at tenant midnight', { tag }, async ({ page }) => {
	const rows = await bills(page, '/finance?status=late');
	const search = page.getByPlaceholder('Nummer oder Kontakt');
	await expect(rows).toHaveCount(4);
	await search.fill('2026-450');
	await expect(rows).toHaveCount(3);
	await page.getByRole('button', { name: 'Fällig · Verzug', exact: true }).click();
	await rows.first().getByRole('link').click();
	await expect(page.getByRole('heading', { level: 1, name: /2026-4501/ })).toBeVisible();
	await page.goBack();
	await expect(search).toHaveValue('2026-450');
	await expect(rows).toHaveCount(3);
	await expect(rows.first()).toContainText('30 Tage Verzug');
	await page.clock.fastForward(14 * 60 * 60 * 1000 + 60000);
	await expect(rows).toHaveCount(4);
	await expect(rows.first()).toContainText('31 Tage Verzug');
	await expect(rows.last()).toContainText('2026-4504');
});
