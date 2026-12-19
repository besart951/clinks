import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses a synthetic workload and two confirmed shifts.');
const tag = ['@spitex', '@time', '@calendar'];
async function open(page: Page, limited = false) {
	const size = page.viewportSize()!;
	await page.setViewportSize({ width: 1440, height: 900 });
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	const info = await page.evaluate((limited: boolean) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const tenantId = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!.id;
		const userId = db.users.find((u) => u.firstName === 'Fatma')!.id;
		const a = db.appointments.find((row) => row.tenantId === tenantId && row.kind === 'spitex')!;
		db.appointments = db.appointments.filter((row) => row.tenantId !== tenantId || row.assigneeId !== userId);
		for (const [index, from, to, status] of [
			[0, '09', '13', 'planned'],
			[1, '08', '09', 'cancelled'],
		] as const) {
			db.appointments.push({
				...a,
				id: ('019be661-2a0f-71fa-91dc-61045e6bc02' + index) as typeof a.id,
				assigneeId: userId,
				start: '2026-11-23T' + from + ':00:00+01:00',
				end: '2026-11-23T' + to + ':00:00+01:00',
				status,
				reserveState: null,
			});
		}
		db.targetTimes = db.targetTimes.filter((row) => row.tenantId !== tenantId || row.userId !== userId);
		const target = db.targetTimes[0];
		db.targetTimes.push(
			{
				...target,
				id: '019be661-2a0f-71fa-91dc-61045e6bc029' as typeof target.id,
				tenantId,
				userId,
				validFrom: '2026-11-01',
				weeklyTargetMinutes: 1800,
			},
			{
				...target,
				id: '019be661-2a0f-71fa-91dc-61045e6bc028' as typeof target.id,
				tenantId,
				userId,
				validFrom: '2026-11-25',
				weeklyTargetMinutes: 1200,
			},
		);
		db.workDays = db.workDays.filter((row) => row.tenantId !== tenantId || row.userId !== userId);
		const absent = db.workDays[0];
		db.workDays.push({
			...absent,
			id: '019be661-2a0f-71fa-91dc-61045e6bc027' as typeof absent.id,
			tenantId,
			userId,
			date: '2026-11-24',
			kind: 'sick',
			half: true,
			note: 'Vertraulicher Testgrund',
		});
		db.workWindows = [
			{
				tenantId,
				userId,
				id: '019be661-2a0f-71fa-91dc-61045e6bc026',
				weekStart: '2026-11-16',
				revision: 1,
				windows: [
					{ weekday: 1, startMinute: 480, endMinute: 840 },
					{ weekday: 3, startMinute: 480, endMinute: 720 },
				],
			},
		];
		if (limited) {
			const owner = db.users.find((u) => u.email === 'besi@stille.ch')!;
			const membership = db.memberships.find((m) => m.tenantId === tenantId && m.userId === owner.id)!;
			const role = db.roles.find((r) => r.tenantId === tenantId && r.id !== membership.roleId)!;
			Object.assign(role, {
				kind: 'custom',
				permissions: ['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write', 'contacts.read'],
			});
			membership.roleId = role.id;
		}
		localStorage.setItem(key, JSON.stringify(db));
		return { userId, tenantId, count: db.appointments.length };
	}, limited);
	await page.setViewportSize(size);
	await page.goto('about:blank');
	await page.goto('/#/spitex');
	await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
	await page.getByRole('menuitem', { name: 'Wochenauslastung' }).click();
	const load = page.getByRole('dialog', { name: /Auslastung der Woche/ });
	await expect(load).toBeVisible();
	return { info, load };
}
for (const width of [390, 1440])
	test('compares target, bookings, gaps and exceptions in the team at ' + width, { tag }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		const { load, info } = await open(page);
		await load.getByRole('button', { name: 'Kapazität' }).press('Enter');
		const person = load.getByRole('button', { name: /^Fatma Yilmaz/ });
		await expect(person).toContainText('Arbeitsfenster ungeklärt');
		await expect(person).toContainText('6:00');
		await expect(person).toContainText('4:00');
		await expect(person).toContainText('2:00');
		await person.press('Enter');
		const edit = load.getByRole('button', { name: /Arbeitsfenster für Fatma/ });
		await edit.click();
		const form = page.getByRole('dialog', { name: 'Arbeitsfenster', exact: true });
		await form.getByRole('button', { name: 'Vorwoche übernehmen' }).click();
		const from = form.getByLabel(/Montag.*Beginn 1/);
		await expect(from).toHaveValue('08:00');
		await from.fill('16:00');
		const save = form.getByRole('button', { name: 'Speichern' });
		await save.click();
		await expect(form.getByRole('alert')).toContainText('ohne Überschneidung');
		await from.fill('08:00');
		await save.click();
		await expect(form).toHaveCount(0);
		await expect(person).toContainText('08:00–09:00');
		await expect(person).toContainText('13:00–14:00');
		await expect(load.getByText('09:00–13:00', { exact: true })).toBeVisible();
		await load.getByRole('button', { name: 'Woche', exact: true }).click();
		await expect(person).toContainText('21:00');
		await expect(person).toContainText('17:00');
		await expect(load.getByText(/Halber Tag gesperrt/)).toBeVisible();
		await expect(load).not.toContainText('Vertraulicher Testgrund');
		await load.getByRole('button', { name: 'Tag', exact: true }).click();
		await load.getByRole('button', { name: /Dienstag/ }).click();
		await expect(person).toContainText('3:00');
		await expect(person).toContainText('Uhrzeit ungeklärt');
		await edit.click();
		await form.getByLabel(/Montag.*Beginn 1/).fill('07:30');
		await form.getByRole('button', { name: 'Vorwoche übernehmen' }).click();
		await expect(form.getByRole('status')).toContainText('Keine weiteren');
		await expect(form.getByLabel(/Montag.*Beginn 1/)).toHaveValue('07:30');
		await form.getByRole('button', { name: 'Abbrechen' }).click();
		await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
		await expect(form).toHaveCount(0);
		expect(
			await page.evaluate((info) => {
				const db: Snapshot = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
				return [
					db.appointments.length,
					db.workWindows.find(
						(w) => w.weekStart === '2026-11-23' && w.tenantId === info.tenantId && w.userId === info.userId,
					)?.windows[0].startMinute,
				];
			}, info),
		).toEqual([info.count, 480]);
	});
test('never offers team capacity to calendar editors without a planning role', { tag }, async ({ page }) => {
	const { load } = await open(page, true);
	await expect(load.getByRole('button', { name: 'Kapazität' })).toHaveCount(0);
	await expect(load).not.toContainText('Fatma Yilmaz');
});
