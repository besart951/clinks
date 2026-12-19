import { expect, test, type Page } from '@playwright/test';
import { remainingPatients } from './remaining-fixture.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses synthetic prescriptions in the demo.');

async function filter(page: Page) {
	await page.getByRole('button', { name: 'Filter', exact: true }).click();
	await page.getByRole('combobox', { name: 'Anzeigen' }).click();
	await page.getByRole('option', { name: 'Noch 0–2 Sitzungen' }).click();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('combobox', { name: 'Anzeigen' })).toBeHidden();
}

for (const width of [1440, 390]) {
	test('finds 0–2 sessions even without a next appointment at ' + width, { tag: '@physio' }, async ({ page }) => {
		await remainingPatients(page);
		await page.setViewportSize({ width, height: 844 });
		const table = page.getByRole('region', { name: 'Patient:innen' });
		const search = page.getByPlaceholder(/Name, Versicherung/);
		await search.fill('Seetest');
		const rows = table.locator('tbody tr');
		await expect(rows).toHaveCount(7);
		await expect(rows.filter({ hasText: 'Elena' })).toContainText('Verordnung abgelaufen');
		await expect(rows.filter({ hasText: 'Greta' })).toContainText('Keine aktive Verordnung');
		await filter(page);
		await expect(rows).toHaveCount(3);
		await expect(page.getByText('Noch 0–2 Sitzungen · 3 Treffer')).toBeVisible();
		await expect(rows.nth(0)).toContainText('Noch 0 Sitzungen');
		await expect(rows.nth(0)).toContainText('Keiner geplant');
		await expect(rows.nth(1)).toContainText('Noch 1 Sitzung');
		await expect(rows.nth(1).locator('time')).toBeVisible();
		await expect(rows.nth(2)).toContainText('Noch 2 Sitzungen');
		await search.fill('Bruno Seetest');
		await expect(rows).toHaveCount(1);
		await expect(page.getByText('Noch 0–2 Sitzungen · 1 Treffer')).toBeVisible();
		await search.fill('David Seetest');
		await expect(page.getByText('Noch 0–2 Sitzungen · 0 Treffer')).toBeVisible();
		await search.fill('Seetest');
		await page.evaluate(() =>
			localStorage.setItem('clinks.workspace.sections', JSON.stringify({ 'patient.prescriptions': false })),
		);
		await table.getByRole('link', { name: /Verordnung von Bruno/ }).click();
		const orders = page.locator('[data-section="patient.prescriptions"]');
		const active = orders.locator('[tabindex="-1"]').filter({ hasText: '01.11.2026' });
		await expect(active).toBeFocused();
		await expect(active).toBeInViewport();
		await expect(active).toContainText('Noch 1 Sitzung');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
	});
}

test('updates the count after a cancellation and a replacement prescription', { tag: '@physio' }, async ({ page }) => {
	await remainingPatients(page);
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const [, , clara] = db.prescriptions;
		db.appointments.find(
			(a: { partyId: string; status: string }) => a.partyId === clara.partyId && a.status === 'done',
		).status = 'cancelled';
		db.prescriptions.at(-1).issuedOn = '2026-11-23';
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	await page.getByPlaceholder(/Name, Versicherung/).fill('Seetest');
	await filter(page);
	await expect(page.getByText('Noch 0–2 Sitzungen · 1 Treffer')).toBeVisible();
	const rows = page.getByRole('region', { name: 'Patient:innen' }).locator('tbody tr');
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText('Aline Seetest');
});
