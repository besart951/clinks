import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database.ts';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Illustrative invoices and deliberately limited roles in the local demo.');
test.use({ timezoneId: 'Europe/Zurich' });
const tag = ['@finance', '@time', '@calendar', '@insights', '@shell'];
async function prepare(
	page: Page,
	role: 'team' | 'full' | 'office' | 'switch' = 'full',
	partial = true,
	empty = false,
) {
	await signIn(page);
	await page.evaluate(
		({ role, partial, empty }: { role: string; partial: boolean; empty: boolean }) => {
			const key = 'clinks.workspace.database.v2';
			const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
			const tenantId = db.tenants.find((t) => t.name === 'Stille Physio')!.id;
			const owner = db.users.find((u) => u.email === 'besi@stille.ch')!.id;
			const invoice = db.invoices.find((i) => i.tenantId === tenantId)!;
			const appointment = db.appointments.find((a) => a.tenantId === tenantId && a.kind === 'physio' && a.partyId)!;
			const partyId = appointment.partyId!;
			const person = db.partyPeople.find((p) => p.partyId === partyId);
			if (person) Object.assign(person, { firstName: 'Anna', lastName: 'Muster' });
			db.parties.find((p) => p.id === partyId)!.displayName = 'Anna Muster';
			db.appointments = db.appointments.filter((a) => a.tenantId !== tenantId);
			db.invoices = db.invoices.filter((i) => i.tenantId !== tenantId);
			const block = db.workBlocks[0];
			db.workBlocks = db.workBlocks.filter((b) => b.tenantId !== tenantId);
			if (!empty) {
				for (const [i, amount, date, payment] of [
					[1, 40000, '2026-11-04', partial ? 15000 : 0],
					[2, 10000, '2026-11-17', 10000],
					[3, 20000, '2026-10-11', 20000],
				] as const) {
					db.invoices.push({
						...invoice,
						id: ('019be661-2a0f-71fa-91dc-61045e6bc03' + i) as typeof invoice.id,
						partyId,
						kind: 'invoice',
						number: '2026-200' + i,
						issueDate: date,
						dueDate: i === 1 ? '2026-11-21' : '2026-12-05',
						status: !payment ? 'open' : payment < amount ? 'partially_paid' : 'paid',
						appointmentIds: [],
						reminders: [],
						lines: [{ description: 'Therapie', quantity: 1, unitPrice: amount, vatRate: 0 }],
						payments: payment ? [{ ...invoice.payments[0], amount: payment, date }] : [],
					});
				}
				const paid = db.invoices.find((i) => i.tenantId === tenantId && i.number === '2026-2002')!;
				for (const [i, date] of [
					[1, '2026-11-09'],
					[2, '2026-11-20'],
					[3, '2026-10-27'],
				] as const) {
					const id = ('019be661-2a0f-71fa-91dc-61045e6bc04' + i) as typeof appointment.id;
					db.appointments.push({
						...appointment,
						id,
						kind: 'physio',
						partyId,
						service: 'general',
						assigneeId: owner,
						start: date + 'T08:00:00.000Z',
						end: date + 'T09:00:00.000Z',
						status: 'done',
						billedInvoiceId: i === 1 ? paid.id : null,
					});
					if (i === 1) paid.appointmentIds = [id];
				}
				db.workBlocks.push({
					...block,
					id: '019be661-2a0f-71fa-91dc-61045e6bc051' as typeof block.id,
					tenantId,
					userId: owner,
					kind: 'work',
					date: '2026-11-09',
					startsAt: '2026-11-09T08:00:00.000Z',
					endsAt: '2026-11-09T12:00:00.000Z',
					note: 'Keine Ausgabe',
				});
			}
			if (role === 'switch') {
				const other = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!.id;
				const member = db.memberships.find((m) => m.tenantId === other && m.userId === owner)!;
				const team = db.roles.find((r) => r.tenantId === other && r.id !== member.roleId)!;
				Object.assign(team, { kind: 'custom', permissions: ['calendar.read', 'time.track', 'time.approve'] });
				member.roleId = team.id;
			} else if (role !== 'full') {
				const membership = db.memberships.find((m) => m.tenantId === tenantId && m.userId === owner)!;
				const custom = db.roles.find((r) => r.tenantId === tenantId && r.id !== membership.roleId)!;
				Object.assign(custom, {
					kind: 'custom',
					permissions:
						role === 'office'
							? ['finance.read']
							: role === 'team'
								? ['calendar.read', 'time.track', 'time.approve']
								: ['calendar.read'],
				});
				membership.roleId = custom.id;
			}
			localStorage.setItem(key, JSON.stringify(db));
		},
		{ role, partial, empty },
	);
	await page.goto('about:blank');
}
const card = (page: Page, title: string) =>
	page.getByRole('main').getByRole('link', { name: new RegExp('^' + title + ' · ') });
async function editLedger(page: Page, change: 'pay' | 'settle') {
	await page.evaluate((mode) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const bill = db.invoices.find((i) => i.number === '2026-2001')!;
		bill.payments = [{ date: '2026-11-22', amount: mode === 'pay' ? 15000 : 40000 }];
		bill.status = mode === 'pay' ? 'partially_paid' : 'paid';
		localStorage.setItem(key, JSON.stringify(db));
	}, change);
	await page.reload();
}
test(
	'checks all four cards against the underlying rows and keeps the date when returning by keyboard',
	{ tag },
	async ({ page }) => {
		await prepare(page, 'full', false);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/dashboard');
		const main = page.getByRole('main');
		await main.getByRole('link', { name: 'Auswertungen' }).press('Enter');
		await expect(card(page, 'Umsatz verrechnet').locator('..')).toContainText('500.00');
		await expect(card(page, 'Offene Debitoren').locator('..')).toContainText('400.00');
		await editLedger(page, 'pay');
		for (const [label, detail, figure, row] of [
			['Umsatz verrechnet', 'revenue', '500.00', 'Anna Muster'],
			['Offene Debitoren', 'owed', '250.00', '2026-2001'],
			['Auslastung Team', 'team', '50', '2:00'],
			['Noch nicht verrechnet', 'unbilled', '1 Termin', '53.28'],
		]) {
			const selected = card(page, label);
			await expect(selected.locator('..')).toContainText(figure);
			await expect(selected).toHaveAccessibleName(new RegExp(label + ' · .*' + figure));
			await selected.press('Enter');
			await expect(page).toHaveURL(new RegExp('period=month&from=2026-11-23&detail=' + detail));
			await expect(main.getByRole('heading', { name: label, exact: true })).toBeFocused();
			await expect(main).toContainText(figure);
			await expect(main).toContainText(row);
			if (detail === 'owed') {
				const bill = main.getByRole('link', { name: /2026-2001/ });
				await expect(bill).toContainText('250.00');
				await expect(bill).toHaveAttribute('href', /finance\/invoices\/019be661-2a0f-71fa-91dc-61045e6bc031/);
			}
			if (detail === 'unbilled') {
				await expect(main.getByRole('link', { name: /Anna Muster/ })).toContainText('53.28');
				await expect(main.getByRole('link', { name: /Anna Muster/ })).toHaveAttribute(
					'href',
					/019be661-2a0f-71fa-91dc-61045e6bc042/,
				);
			}
			await main.getByRole('link', { name: 'Zur Übersicht' }).press('Enter');
			await expect(selected).toBeVisible();
		}
		await main.getByRole('button', { name: 'Vorheriger Zeitraum' }).click();
		const sales = card(page, 'Umsatz verrechnet');
		await expect(sales.locator('..')).toContainText('200.00');
		await sales.click();
		await expect(page).toHaveURL(/from=2026-10-01&detail=revenue/);
		await page.goBack();
		await expect(sales.locator('..')).toContainText('200.00');
		// Receivables are today's balance across all periods. A settled ledger is a real zero.
		await expect(card(page, 'Offene Debitoren').locator('..')).toContainText('250.00');
		await editLedger(page, 'settle');
		await expect(card(page, 'Offene Debitoren').locator('..')).toContainText('0.00');
		await expect(card(page, 'Offene Debitoren').locator('..')).not.toContainText('250.00');
	},
);
test('separates no records from a zero balance', { tag }, async ({ page }) => {
	await prepare(page, 'full', true, true);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/#/insights');
	await expect(card(page, 'Offene Debitoren').locator('..')).toHaveText('–');
	await expect(page.getByText('Noch keine Belege')).toBeVisible();
	await expect(page.getByText('Keine Daten in diesem Zeitraum')).toHaveCount(2);
	await expect(page.getByText('Keine erfasste Arbeitszeit', { exact: true })).toBeVisible();
	const empty = card(page, 'Auslastung Team');
	await expect(empty).toHaveAccessibleName('Auslastung Team · – · Details');
	const target = await empty.boundingBox();
	expect(target?.width).toBeGreaterThanOrEqual(24);
	expect(target?.height).toBeGreaterThanOrEqual(24);
	await empty.press('Enter');
	await expect(page.getByRole('heading', { name: 'Auslastung Team', exact: true })).toBeFocused();
});
test(
	'keeps financial lines out of the team view and its workbook, including a forced URL',
	{ tag },
	async ({ page }) => {
		await prepare(page, 'team');
		await page.goto('/#/insights?detail=owed');
		await expect(card(page, 'Auslastung Team').locator('..')).toContainText('50');
		await expect(page.getByRole('main')).not.toContainText(/CHF|Umsatz|Debitoren|Anna Muster/);
		const downloaded = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Export', exact: true }).click();
		const file = await readFile(await (await downloaded).path());
		expect(file.includes('xl/worksheets/sheet1.xml')).toBe(true);
		expect(file.includes('xl/worksheets/sheet2.xml')).toBe(false);
		expect(file.includes('2026-2001')).toBe(false);
	},
);
test('hides staff and appointments without their permissions, even through a deep link', { tag }, async ({ page }) => {
	await prepare(page, 'office');
	await page.goto('/#/insights?detail=team');
	await expect(card(page, 'Umsatz verrechnet').locator('..')).toContainText('500.00');
	await expect(page.getByRole('main')).not.toContainText(/Auslastung|Noch nicht verrechnet|Anna Muster/);
});
test('removes the old ledger as soon as a workspace without finance is active', { tag }, async ({ page }) => {
	await prepare(page, 'switch');
	await page.goto('/#/insights?detail=owed');
	await expect(page.getByRole('main')).toContainText('2026-2001');
	const trigger = page.getByRole('button', { name: 'Arbeitsbereich' }).first();
	await trigger.evaluate((button) => {
		const check = () => {
			if (
				button.textContent?.includes('Stille Spitex') &&
				/CHF|2026-2001|Offene Debitoren/.test(document.querySelector('main')?.textContent ?? '')
			)
				document.body.dataset.staleReport = 'yes';
		};
		new MutationObserver(check).observe(document.body, { childList: true, subtree: true, characterData: true });
	});
	await trigger.click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(trigger).toContainText('Stille Spitex');
	await page.getByRole('main').getByRole('link', { name: 'Auswertungen' }).click();
	await expect(card(page, 'Auslastung Team')).toBeVisible();
	await expect(page.getByRole('main')).not.toContainText(/CHF|2026-2001|Offene Debitoren/);
	await expect(page.locator('body')).not.toHaveAttribute('data-stale-report', 'yes');
});
