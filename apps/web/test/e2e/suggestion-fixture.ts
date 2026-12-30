import { expect, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';

/** A one-hour visit, a perfect gap, a meeting, an absence and a one-minute conflict. */
export async function suggestionFixture(page: Page, mode: 'open' | 'empty' | 'restricted' | 'hold' = 'open') {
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
				reserveState: null,
			});
		}
		db.visitReserves = db.visitReserves.filter((row) => row.id !== id(10));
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
	const trigger = page.getByRole('button', { name: /zuweisen an$/ });
	const panel = page.locator('[data-visit-panel]').or(page.getByRole('dialog', { name: /Beispielbesuch/ }));
	const state = () =>
		page.evaluate((id) => {
			const db: Snapshot = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
			const visit = db.appointments.find((a) => a.id === id)!;
			const instant = (value: string) => new Date(value).toISOString();
			return {
				assigneeId: visit.assigneeId,
				start: instant(visit.start),
				end: instant(visit.end),
				revision: visit.revision,
			};
		}, info.visit);
	await trigger.click();
	await expect(panel).toBeVisible();
	return { trigger, panel, free: info.free, state };
}

/** A series on Tuesdays and Thursdays over three weeks; Fatma works both days and is busy on the first Thursday. */
export async function seriesFixture(page: Page) {
	const dates = ['2032-01-06', '2032-01-08', '2032-01-13', '2032-01-15', '2032-01-20', '2032-01-22'];
	await page.evaluate((dates) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const tenantId = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!.id;
		const userId = db.users.find((u) => u.firstName === 'Fatma')!.id;
		const source = db.appointments.find(
			(v) => v.tenantId === tenantId && v.kind === 'spitex' && v.partyId && !v.assigneeId,
		)!;
		db.partyRoles.find((r) => r.role === 'client' && r.partyId === source.partyId)!.status = 'active';
		const facet = db.clientFacets.find((f) => f.partyId === source.partyId);
		if (facet) facet.status = 'active';
		const id = (n: number) => '019be661-2a0f-71fa-91dc-61045e6bc0' + n;
		const seriesId = id(65) as NonNullable<typeof source.seriesId>;
		for (const [n, weekStart] of ['2032-01-05', '2032-01-12', '2032-01-19'].entries())
			db.workWindows.push({
				id: id(20 + n),
				userId,
				tenantId,
				revision: 1,
				weekStart,
				windows: [2, 4].map((weekday) => ({ weekday, startMinute: 420, endMinute: 1100 })),
			});
		db.visitNeeds.push({
			id: seriesId,
			tenantId,
			revision: 1,
			createdAt: source.createdAt,
			updatedAt: source.updatedAt,
			title: 'Morgenpflege',
			notes: '',
			partyId: source.partyId!,
			startTime: '08:00',
			durationMinutes: 30,
			arrivalWindow: null,
			startsOn: dates[0]!,
			endsOn: dates.at(-1)!,
			weekdays: [2, 4],
		});
		const visit = (n: number, date: string) => ({
			...source,
			id: id(n) as typeof source.id,
			title: 'Morgenpflege',
			seriesId,
			start: date + 'T08:00:00+01:00',
			end: date + 'T08:30:00+01:00',
			revision: 1,
			arrivalWindow: null,
			service: null,
			visitOrigin: { date, revision: 1 },
			status: 'planned' as const,
			reserveState: null,
			billedInvoiceId: null,
		});
		dates.forEach((date, index) => db.appointments.push(visit(30 + index, date)));
		db.appointments.push({ ...visit(50, dates[1]!), title: 'Besetzt', seriesId: null, assigneeId: userId });
		localStorage.setItem(key, JSON.stringify(db));
	}, dates);
	await page.goto('about:blank');
	await page.goto('/#/spitex?date=' + dates[0]);
	return () =>
		page.evaluate(() => {
			const db: Snapshot = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
			return Object.fromEntries(
				db.appointments
					.filter((a) => a.seriesId === '019be661-2a0f-71fa-91dc-61045e6bc065')
					.map((a) => [a.visitOrigin!.date, db.users.find((user) => user.id === a.assigneeId)?.firstName ?? null]),
			);
		});
}
