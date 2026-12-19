import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database.ts';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses isolated demo invoices with known issue dates.');
test.use({ timezoneId: 'America/New_York' });
const tag = ['@insights', '@finance'];

async function openNovember(page: Page) {
	await signIn(page);
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const tenant = db.tenants.find((t) => t.name === 'Stille Physio')!;
		const rows = db.invoices.filter((i) => i.tenantId === tenant.id);
		const amounts: [string, number][] = [
			['2026-11-01', 1300],
			['2026-11-23', -100],
			['2026-11-24', 850],
			['2026-10-23', 1000],
			['2026-10-29', 110],
			['2025-11-23', 1500],
			['2025-11-30', 200],
			['2025-10-10', -500],
		];
		rows.forEach((invoice, i) => {
			const entry = amounts[i];
			if (!entry) {
				invoice.status = 'draft';
				return;
			}
			const [day, chf] = entry;
			invoice.kind = chf < 0 ? 'credit_note' : 'invoice';
			invoice.issueDate = day;
			invoice.status = 'paid';
			invoice.lines = [{ description: 'Therapie', quantity: 1, unitPrice: Math.abs(chf) * 100, vatRate: 0 }];
		});
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	await page.getByRole('link', { name: 'Auswertungen' }).first().click();
	await expect(page.getByText('Umsatz verrechnet')).toBeVisible();
	return page.locator('dl[aria-label="Umsatzvergleich"]');
}

for (const width of [1440, 390]) {
	test('compares both cutoff dates and restores full months at ' + width, { tag }, async ({ page }) => {
		const comparison = await openNovember(page);
		await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
		await expect(page.getByText('Vorläufig bis 23.11.2026')).toBeVisible();
		await expect(page.getByText("CHF 1'200.00", { exact: true }).first()).toBeVisible();
		const previous = comparison.locator('div').filter({ hasText: 'Vormonat' });
		const priorYear = comparison.locator('div').filter({ hasText: 'Vorjahresmonat' });
		await expect(previous).toContainText('1.–23. Oktober 2026');
		await expect(previous).toContainText('+ CHF 200.00');
		await expect(previous).toContainText('+20 %');
		await expect(priorYear).toContainText('1.–23. November 2025');
		await expect(priorYear).toContainText('− CHF 300.00');
		await expect(priorYear).toContainText('−20 %');
		await expect(page.getByText(/gegenüber dem Zeitraum davor/)).toHaveCount(0);
		expect(await comparison.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
		await page.getByRole('button', { name: 'Vorheriger Zeitraum' }).click();
		await expect(page.getByText(/Vorläufig bis/)).toHaveCount(0);
		await expect(previous).toContainText('September 2026');
		await expect(previous).toContainText('Kein Prozentvergleich');
		await expect(priorYear).toContainText('Oktober 2025');
		await expect(priorYear).toContainText('Bei negativem Umsatz');
		await expect(priorYear).toContainText("+ CHF 1'610.00");
		await expect(comparison).not.toContainText(/%|NaN|Infinity/);
		for (const name of ['Woche', 'Quartal', 'Jahr']) {
			await page.getByRole('radio', { name, exact: true }).click();
			await expect(comparison).toHaveCount(0);
			await expect(page.getByRole('list', { name: 'Umsatz' }).getByRole('listitem')).toHaveCount(6);
		}
	});
}
test(
	'updates the cutoff on Zurich midnight while the browser is still on the previous day',
	{ tag },
	async ({ page }) => {
		const comparison = await openNovember(page);
		await expect(comparison).toContainText('+20 %');
		await page.clock.fastForward('14:00:00');
		await expect(page.getByText('Vorläufig bis 24.11.2026')).toBeVisible();
		await expect(comparison).toContainText('1.–24. Oktober 2026');
		await expect(comparison).toContainText('+105 %');
		await expect(comparison).toContainText('1.–24. November 2025');
	},
);
