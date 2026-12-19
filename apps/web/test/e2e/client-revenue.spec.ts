import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database.ts';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses a local billing period and isolated directory roles.');
test.use({ timezoneId: 'Europe/Zurich' });
const tag = ['@finance', '@insights'];

async function openRevenue(page: Page, limited = false, large = false) {
	await signIn(page);
	const bill = await page.evaluate(
		({ limited, large }) => {
			const key = 'clinks.workspace.database.v2';
			const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
			const { id } = db.tenants.find((t) => t.name === 'Stille Physio')!;
			const clients = db.partyRoles
				.filter((r) => r.tenantId === id && r.role === 'patient')
				.map((r) => r.partyId)
				.sort();
			const [a, b, c, payer] = clients;
			db.partyRoles = db.partyRoles.filter((r) => r.partyId !== payer);
			for (const p of db.parties) {
				if (p.id === a || p.id === b) p.displayName = 'Mara Keller';
				if (p.id === payer) p.displayName = 'Kasse Biel';
				if (p.id === c) p.displayName = 'Nina Zimmermann';
			}
			for (const p of db.partyPeople) {
				if (p.partyId === a || p.partyId === b) Object.assign(p, { firstName: 'Mara', lastName: 'Keller' });
				if (p.partyId === c) Object.assign(p, { firstName: 'Nina', lastName: 'Zimmermann' });
			}
			const invoices = db.invoices.filter((i) => i.tenantId === id);
			const visits = db.appointments.filter((v) => v.tenantId === id && v.kind === 'physio');
			for (const v of db.appointments) if (v.tenantId === id) v.billedInvoiceId = null;
			visits[0].partyId = a;
			visits[0].billedInvoiceId = invoices[0].id;
			const values = [200, -50, 110, 60, 330, 120, large ? 1234567 : 500, 25, 40];
			const parties = [payer, a, b, payer, c, c, c, b, b];
			invoices.forEach((inv, i) => {
				if (i >= values.length) {
					inv.status = 'draft';
					return;
				}
				const amount = values[i];
				inv.number = '2026-12' + String(i + 1).padStart(2, '0');
				inv.issueDate = i === 8 ? '2026-11-24' : i === 7 ? '2026-10-08' : '2026-11-12';
				inv.dueDate = '2026-12-12';
				inv.status = i === 4 ? 'draft' : i === 5 ? 'cancelled' : 'paid';
				inv.kind = amount < 0 ? 'credit_note' : 'invoice';
				inv.partyId = parties[i];
				inv.appointmentIds = i === 0 ? [visits[0].id] : [];
				inv.lines = [{ description: 'Behandlung', quantity: 1, unitPrice: Math.abs(amount) * 100, vatRate: 0 }];
				inv.payments = amount < 0 ? [] : [{ amount: Math.abs(amount) * 100, date: '2026-11-21' }];
			});
			if (limited) {
				const role = db.roles.find((r) => r.tenantId === id && r.name === 'Empfang')!;
				role.permissions = ['finance.read'];
				const me = db.users.find((u) => u.email === 'besi@stille.ch')!;
				db.memberships.find((m) => m.userId === me.id && m.tenantId === id)!.roleId = role.id;
			}
			localStorage.setItem(key, JSON.stringify(db));
			return invoices[0].id;
		},
		{ limited, large },
	);
	await page.reload();
	await page.getByRole('link', { name: 'Auswertungen' }).first().click();
	const title = page.locator('summary').filter({ hasText: 'Umsatz nach Klient:in' });
	await expect(page.getByText(large ? "CHF 1'234'887.00" : 'CHF 820.00', { exact: true }).first()).toBeVisible();
	await title.press('Enter');
	const card = page.locator('details').filter({ has: title });
	const rows = card.locator('details').locator('summary');
	const search = card.getByRole('searchbox');
	return { bill, card, rows, search };
}

for (const width of [1440, 390]) {
	test(
		'groups issued documents by client and leads from the payer to the exact bill at ' + width,
		{ tag },
		async ({ page }) => {
			const { bill, card, rows, search } = await openRevenue(page);
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			await expect(rows).toHaveCount(4);
			await expect(rows.nth(0)).toContainText('Nina Zimmermann');
			await expect(rows.nth(1)).toContainText('Mara Keller (1)');
			await expect(rows.nth(1)).toContainText('2 Belege');
			await expect(rows.nth(1)).toContainText('CHF 150.00');
			await expect(rows.nth(2)).toContainText('Mara Keller (2)');
			await expect(rows.nth(3)).toContainText('Nicht zugeordnet');
			await expect(rows.nth(3)).toContainText('CHF 60.00');
			await search.fill('keLLer');
			await expect(rows).toHaveCount(2);
			await search.fill('1201');
			await expect(rows).toHaveCount(1);
			await rows.first().press('Enter');
			await expect(card.getByRole('link')).toHaveCount(2);
			await expect(card.getByRole('link', { name: /1202/ })).toContainText('− CHF 50.00');
			expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
			await card.getByRole('link', { name: /1201/ }).click();
			await expect(page).toHaveURL(new RegExp('/finance/invoices/' + bill));
		},
	);
}
test(
	'uses the same period as the total, keeps namesakes stable and shows an empty period',
	{ tag },
	async ({ page }) => {
		const { rows, card } = await openRevenue(page);
		const prev = page.getByRole('button', { name: 'Vorheriger Zeitraum' });
		await prev.click();
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText('Mara Keller (2)');
		await expect(rows.first()).toContainText('CHF 25.00');
		await prev.click();
		await expect(card).toContainText('Keine ausgestellten Belege');
	},
);
test(
	'retains the total without exposing client associations or names without contact access',
	{ tag },
	async ({ page }) => {
		const { rows, card } = await openRevenue(page, true);
		await expect(rows).toHaveCount(1);
		await expect(rows.first()).toContainText('Nicht zugeordnet');
		await expect(rows.first()).toContainText('CHF 820.00');
		await rows.first().click();
		await expect(card.getByRole('link')).toHaveCount(5);
		await expect(card).not.toContainText(/Keller|Zimmermann|Kasse Biel/);
		await expect(page.getByText('Noch nicht verrechnet', { exact: true })).toHaveCount(0);
	},
);

test('keeps large revenue labels and complete amounts visible on a small phone', { tag }, async ({ page }) => {
	const { card, rows } = await openRevenue(page, false, true);
	await page.setViewportSize({ width: 320, height: 844 });
	await rows.first().click();
	await expect(card.getByRole('link').first()).toContainText("CHF 1'234'567.00");
	const chart = page.getByRole('list', { name: 'Umsatz', exact: true });
	await expect(chart.getByRole('listitem').last()).toContainText("1'234'887");
	await page.evaluate(() => document.fonts.ready);
	for (const block of [card, chart])
		expect(await block.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	const amount = page.locator('dl[aria-label="Kennzahlen"] dd').first();
	expect(await amount.evaluate((el) => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
