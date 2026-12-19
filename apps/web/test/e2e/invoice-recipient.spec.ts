import { expect, test } from '@playwright/test';

import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses synthetic documents of three recipients.');
for (const width of [390, 1440])
	test(
		'proposes recurring lines only for the selected recipient at ' + width,
		{ tag: ['@finance', '@physio'] },
		async ({ page }) => {
			await signIn(page);
			const { a, count } = await page.evaluate(() => {
				const key = 'clinks.workspace.database.v2';
				const db: import('../../src/lib/data/database.ts').Snapshot = JSON.parse(localStorage.getItem(key)!);
				const { id } = db.tenants.find((t) => t.name === 'Stille Physio')!;
				const [a, b, c] = db.partyRoles.filter((r) => r.tenantId === id && r.role === 'patient').map((r) => r.partyId);
				const names = ['Laura Sommer', 'Martin Winter', 'Robin Frei'];
				for (const [i, partyId] of [a, b, c].entries()) {
					const [firstName, lastName] = names[i].split(' ');
					Object.assign(
						db.partyPeople.find((person) => person.partyId === partyId)!,
						{ firstName, lastName },
					);
					Object.assign(
						db.parties.find((person) => person.id === partyId)!,
						{ displayName: names[i], archived: false },
					);
				}
				const bills = db.invoices.filter((inv) => inv.tenantId === id);
				for (const [i, inv] of bills.entries()) {
					const other = i === 3 || i === 4;
					Object.assign(inv, {
						partyId: other ? b : a,
						issueDate: '2026-11-' + (10 + i),
						appointmentIds: [],
						status: i >= 8 ? 'draft' : i === 6 ? 'cancelled' : 'paid',
						kind: i === 5 ? 'credit_note' : 'invoice',
					});
					const amount = i === 2 ? 7950 : 5500;
					inv.lines = [
						{
							description: i >= 5 && i !== 7 ? 'Spezialposten' : other ? 'Übungsband Privat' : 'Materialpauschale',
							quantity: 3,
							unitPrice: amount,
							vatRate: i === 2 ? 810 : 0,
						},
					];
					if (!other && i < 2)
						inv.lines.push({
							description: 'Tarifposition 7311 · Frühere Position',
							quantity: 2,
							unitPrice: 2500,
							vatRate: 810,
						});
					if (i === 7) inv.lines = [{ description: 'Spezialposten', quantity: 2, unitPrice: 3500, vatRate: 260 }];
				}
				localStorage.setItem(key, JSON.stringify(db));
				return { a, b, c, count: db.invoices.length };
			});
			await page.setViewportSize({ width, height: 844 });
			await page.goto('about:blank');
			await page.goto('/#/finance/invoices/new?contact=' + a);
			const panel = page.getByRole('complementary', { name: 'Angaben zur Rechnung' });
			const items = panel.getByRole('list', { name: 'Vorschläge' });
			const buttons = items.getByRole('button');
			await expect(buttons).toHaveCount(2);
			await expect(buttons.first()).toContainText('Materialpauschale');
			await expect(buttons.first()).toContainText('CHF 79.50 / Einheit');
			await expect(buttons.first()).toContainText(/MWST 8[.,]1\s?%/);
			await expect(buttons.first()).toContainText('3 Rechnungen · zuletzt 12.11.2026');
			await expect(buttons.nth(1)).toContainText('7311');
			await expect(buttons.nth(1)).toContainText('aktueller Tarif');
			await panel.getByRole('button', { name: /Weitere Vorschläge/ }).click();
			await expect(items.getByText('Materialpauschale', { exact: true })).toHaveCount(1);
			await expect(buttons.filter({ hasText: '7311' })).toHaveCount(1);
			await expect(items).not.toContainText('Übungsband Privat');
			await expect(items).not.toContainText('Spezialposten');
			const description = panel.getByLabel('Beschreibung').first();
			const choose = async (name: string) => {
				await panel.getByRole('combobox').first().click();
				await page.getByPlaceholder('Kontakt suchen …', { exact: true }).fill(name);
				await page.getByRole('option', { name: new RegExp(name) }).click();
			};
			await choose('Martin Winter');
			await expect(buttons.first()).toContainText('Übungsband Privat');
			await expect(items).not.toContainText('Materialpauschale');
			await choose('Robin Frei');
			await expect(items).not.toContainText('Übungsband Privat');
			await expect(items).not.toContainText('Materialpauschale');
			await expect(buttons.first()).toContainText('7301');
			await choose('Laura Sommer');
			await expect(description).toHaveValue('');
			await buttons.first().press('Enter');
			await expect(description).toHaveValue('Materialpauschale');
			await expect(panel.getByLabel('Preis CHF').first()).toHaveValue(/79[.,]5/);
			await expect(panel.getByLabel('Menge', { exact: true }).first()).toHaveValue('1');
			await description.fill('Material angepasst');
			await expect(description).toHaveValue('Material angepasst');
			const unchanged = await page.evaluate(
				() => JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!).invoices.length,
			);
			expect(unchanged).toBe(count);
			await expect(page).toHaveURL(/finance\/invoices\/new/);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		},
	);
