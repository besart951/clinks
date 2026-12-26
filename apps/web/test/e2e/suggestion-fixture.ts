import { expect, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';

/** A one-hour visit, a perfect gap, a meeting, an absence and a one-minute conflict. */
export async function suggestionFixture(
	page: Page,
	mode: 'open' | 'reserve' | 'empty' | 'restricted' | 'hold' = 'open',
) {
	const info = await page.evaluate((mode) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const tenantId = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!.id;
		const user = (name: string) => db.users.find((u) => u.firstName === name)!.id;
		const owner = user('Besi'),
			free = user('Fatma'),
			busy = user('Daniel'),
			away = user('Ruth'),
			gap = user('Luca');
		const source = db.appointments.find((a) => a.tenantId === tenantId && a.kind === 'spitex')!;
		const date = '2026-11-23';
		db.appointments = db.appointments.filter((a) => a.tenantId !== tenantId || !a.start.startsWith(date));
		const id = (n: number) => '019be661-2a0f-71fa-91dc-61045e6bc0' + n;
		const at = (time: string) => date + 'T' + time + ':00+01:00';
		for (const [n, assigneeId, from, to] of [
			[10, null, '10:00', '11:00'],
			[11, free, '09:00', '10:00'],
			[12, free, '11:00', '12:00'],
			[13, busy, '10:45', '11:00'],
			[14, gap, '10:05', '10:06'],
		] as const) {
			db.appointments.push({
				...source,
				id: id(n) as typeof source.id,
				title: 'Beispielbesuch',
				kind: n === 13 ? 'meeting' : 'spitex',
				assigneeId,
				status: 'planned',
				start: at(from),
				end: at(to),
				arrivalWindow: null,
				seriesId: null,
				revision: 1,
				reserveState: mode === 'reserve' && n === 10 ? 'open' : null,
			});
		}
		db.visitReserves = db.visitReserves.filter((row) => row.id !== id(10));
		if (mode === 'reserve')
			db.visitReserves.push({
				id: id(10),
				tenantId,
				sourceLabel: null,
				candidates: [
					{ userId: busy, status: 'pending' },
					{ userId: free, status: 'pending' },
				],
			});
		db.workDays = db.workDays.filter((row) => row.tenantId !== tenantId || row.date !== date);
		db.workDays.push({
			...db.workDays[0],
			id: id(30) as (typeof db.workDays)[number]['id'],
			tenantId,
			userId: away,
			date,
			kind: 'sick',
			half: false,
			note: 'Privater Grund',
		});
		db.workWindows = (mode === 'empty' ? [] : [free, busy, away, gap, owner]).map((userId, i) => ({
			id: id(20 + i),
			tenantId,
			userId,
			revision: 1,
			weekStart: date,
			windows: [{ weekday: 1, startMinute: 480, endMinute: 1020 }],
		}));
		if (mode === 'hold') {
			localStorage.setItem(
				'clinks.demo.public-booking.v1',
				JSON.stringify({
					holds: [
						{
							tenant: tenantId,
							expires: Date.now() + 600000,
							slots: [{ assigneeId: owner, startsAt: at('10:40'), endsAt: at('10:50') }],
						},
					],
					bookings: [],
				}),
			);
		}
		if (mode === 'restricted') {
			const m = db.memberships.find((m) => m.tenantId === tenantId && m.userId === owner)!;
			const r = db.roles.find((r) => r.tenantId === tenantId && r.id !== m.roleId)!;
			Object.assign(r, {
				kind: 'custom',
				permissions: ['spitex.read', 'spitex.write', 'calendar.read', 'calendar.write', 'contacts.read'],
			});
			m.roleId = r.id;
		}
		localStorage.setItem(key, JSON.stringify(db));
		return { free, visit: id(10), date };
	}, mode);
	await page.goto('about:blank');
	await page.goto('/#/spitex?date=' + info.date);
	const trigger = page.getByRole('button', { name: /^Vorschläge für/ });
	const dialog = page.getByRole('dialog', { name: 'Wer kann übernehmen?' });
	const state = () =>
		page.evaluate((id) => {
			const db: Snapshot = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
			const visit = db.appointments.find((a) => a.id === id)!;
			return { assigneeId: visit.assigneeId, start: visit.start, end: visit.end, revision: visit.revision };
		}, info.visit);
	if (mode === 'restricted') {
		await expect(page.getByRole('button', { name: /zuweisen an$/ })).toBeVisible();
		await expect(trigger).toHaveCount(0);
	} else {
		await trigger.click();
		await expect(dialog).toBeVisible();
	}
	return { trigger, dialog, free: info.free, state };
}
