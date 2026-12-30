import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Sets an overdue insurer invoice in the demo store.');

for (const width of [390, 1440])
	test(
		'keeps the intermediary requirement visible for both send actions at ' + width,
		{ tag: ['@finance', '@physio'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 850 });
			await signIn(page);
			const id = await page.evaluate(() => {
				const key = 'clinks.workspace.database.v2';
				const db: import('../../src/lib/data/snapshot.ts').Snapshot = JSON.parse(localStorage.getItem(key)!);
				const tenant = db.tenants.find((t) => t.name === 'Stille Physio')!;
				const invoice = db.invoices.find(
					(row) => row.tenantId === tenant.id && row.status === 'open' && row.kind === 'invoice',
				)!;
				invoice.dueDate = '2026-09-30';
				invoice.reminders = [];
				invoice.reminderLevel = 0;
				invoice.payments = [];
				invoice.physioCase = {
					billingMode: 'tiers_payant',
					law: 'VVG',
					reason: 'disease',
					prescriptionId: null,
					referrerGln: '',
					diagnosis: '',
					sex: null,
				};
				localStorage.setItem(key, JSON.stringify(db));
				// The tariff check starts after the invoice itself has loaded.
				localStorage.setItem(
					'clinks.workspace.network',
					JSON.stringify({ minLatency: 180, maxLatency: 180, failureRate: 0, simulateOffline: false }),
				);
				return invoice.id;
			});
			await page.goto('about:blank');
			await page.addInitScript(() => {
				const passed = 'Alle Pflichtangaben und Tarifregeln erfüllt.';
				new MutationObserver(() => {
					if (
						document.getElementById('physio-check-title')?.parentElement?.parentElement?.textContent?.includes(passed)
					)
						document.documentElement.dataset.prematureCheck = 'true';
				}).observe(document, { childList: true, subtree: true, characterData: true });
			});
			await page.goto('/#/finance/invoices/' + id);
			const reason = /Tiers payant braucht einen Vermittler/;
			await expect(page.getByText(reason)).toBeVisible();
			for (const name of ['Senden', '1. Mahnung senden']) {
				const action = page.getByRole('button', { name, exact: true });
				await expect(action).toBeDisabled();
				await expect(action).toHaveAccessibleDescription(reason);
			}
			await expect(page.getByText('Tiers payant: Versand erst mit Vermittler', { exact: true })).toBeVisible();
			expect(await page.locator('html').getAttribute('data-premature-check')).toBeNull();
			await expect(page.getByRole('button', { name: /Zahlung erfassen/ })).toBeEnabled();
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		},
	);
