import { test, expect } from '@playwright/test';
import { signIn } from './helpers.ts';
import type { Snapshot } from '../../src/lib/data/database';
import { layoutProblems } from './layout-probe.ts';
test.use({ timezoneId: 'UTC' });
test.skip(!!process.env.VITE_API_URL, 'Uses a demo client with two visits.');
test(
	'assigns two visits independently, repeats mornings and reviews weekday changes',
	{ tag: ['@spitex', '@calendar'] },
	async ({ page }, info) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		await expect(page.locator('[data-client-visits]').first()).toBeVisible();
		await page.evaluate(() => {
			const key = 'clinks.workspace.database.v2';
			const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
			const tenantId = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!.id;
			const userId = db.users.find((u) => u.firstName === 'Fatma')!.id;
			const source = db.appointments.find(
				(v) => v.tenantId === tenantId && v.kind === 'spitex' && v.partyId && !v.assigneeId,
			)!;
			// Recurring needs are only available for active clients. The seed also includes inquiries.
			db.partyRoles.find((r) => r.role === 'client' && r.partyId === source.partyId)!.status = 'active';
			const facet = db.clientFacets.find((f) => f.partyId === source.partyId);
			if (facet) facet.status = 'active';
			const date = '2032-01-06';
			const id = (n: number) => '019be661-2a0f-71fa-91dc-61045e6bc0' + n;
			db.workWindows.push({
				id: id(21),
				userId,
				tenantId,
				revision: 1,
				weekStart: '2032-01-05',
				windows: [{ weekday: 2, startMinute: 420, endMinute: 1100 }],
			});
			const seriesId = id(65) as NonNullable<typeof source.seriesId>;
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
				startsOn: date,
				endsOn: '2032-01-13',
				weekdays: [2],
			});
			for (const [n, day, time] of [
				[11, date, '08'],
				[12, date, '13'],
				[13, '2032-01-13', '08'],
			] as const) {
				db.appointments.push({
					...source,
					id: id(n) as typeof source.id,
					title: n === 12 ? 'Betreuung' : 'Morgenpflege',
					seriesId: n === 12 ? null : seriesId,
					start: day + 'T' + time + ':00:00+01:00',
					end: day + 'T' + time + ':30:00+01:00',
					revision: 1,
					arrivalWindow: null,
					service: null,
					visitOrigin: { date: day, revision: 1 },
					status: 'planned',
					reserveState: null,
					billedInvoiceId: null,
				});
			}
			localStorage.setItem(key, JSON.stringify(db));
		});
		await page.goto('about:blank');
		await page.goto('/#/spitex?date=2032-01-06');
		const card = page.locator('[data-client-visits]').first();
		await expect(card).toContainText('0/2 geplant');
		await expect(card.locator('[draggable=true]')).toHaveCount(2);
		const sheet = page.getByRole('dialog', { name: /Wochenplan/ });
		await card.getByRole('button', { name: /Wochenplan von/ }).click();
		await expect(sheet.getByRole('button', { name: /Einsatz hinzufügen/ })).toHaveCount(7);
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await page.screenshot({ path: info.outputPath('week-' + width + '.png') });
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await sheet.getByRole('button', { name: 'Wochenplan ändern' }).click();
		await sheet.getByLabel('Beginn', { exact: true }).fill('09:15');
		await sheet.getByRole('button', { name: 'Vorschau' }).click();
		await expect(sheet).toContainText('2 von 2');
		const second = sheet.getByRole('checkbox').nth(1);
		await second.click();
		await expect(sheet).toContainText('1 von 2');
		await second.click();
		await expect(sheet).toContainText('2 von 2');
		await sheet.getByRole('button', { name: 'Übernehmen' }).click();
		await expect(sheet).toContainText('09:15');
		await sheet.getByRole('button', { name: 'Zuweisung wiederholen' }).click();
		const unit = sheet.getByRole('combobox', { name: 'Zeiteinheit' });
		await expect(unit).toHaveText('Woche');
		await expect(sheet).toContainText('Dienstag · Wöchentlich');
		await unit.click();
		await page.getByRole('option', { name: 'Tag', exact: true }).click();
		await expect(sheet).toContainText('Täglich');
		await unit.click();
		await page.getByRole('option', { name: 'Woche', exact: true }).click();
		await sheet.getByText('Person wählen', { exact: true }).first().click();
		await page.getByRole('option', { name: /Fatma/ }).first().click();
		await sheet.getByLabel('Abstand', { exact: true }).fill('2');
		await expect(unit).toHaveText('Wochen');
		await sheet.getByRole('button', { name: 'Vorschau' }).click();
		await expect(sheet).toContainText('1 von 1 ausgewählt');
		await expect(sheet).toContainText('Alle 2 Wochen');
		await sheet.getByRole('button', { name: 'Übernehmen' }).click();
		await expect(page.getByText('Regel gespeichert · 1 Einsatz angepasst', { exact: true })).toBeVisible();
		await expect(sheet).toContainText('Fatma');
		await page.keyboard.press('Escape');
		await expect(card).toContainText('1/2 geplant');
		await card.getByRole('button', { name: /zuweisen an$/ }).click();
		const assignment = page.getByRole('dialog', { name: 'Zuweisen' });
		await assignment.getByRole('combobox').click();
		await page
			.getByRole('option', { name: /Daniel/ })
			.first()
			.click();
		await assignment.getByRole('button', { name: 'Zuweisen', exact: true }).click();
		await expect(card).toContainText('2/2 geplant');
		await expect(card).toContainText('Fatma');
		await expect(card).toContainText('Daniel');
		await card.getByRole('button', { name: /Behandlungsplan von/ }).click();
		const plan = page.getByRole('dialog', { name: /Behandlungsplan/ });
		await expect(plan.getByRole('button', { name: 'Einsatz hinzufügen', exact: true })).toBeVisible();
		await plan.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(card.locator('[draggable=true]')).toHaveCount(0);
		await card.getByRole('button', { name: /Wochenplan von/ }).click();
		await sheet.getByRole('button', { name: /Einsatz hinzufügen · Donnerstag/ }).click();
		await sheet.getByLabel('Tätigkeit').fill('Abendpflege');
		await sheet.getByLabel('Beginn', { exact: true }).fill('17:00');
		await sheet.getByRole('switch', { name: 'Wiederholen' }).click();
		await sheet.getByLabel('Abstand').fill('2');
		await sheet.getByRole('button', { name: '2 offene Einsätze anlegen' }).click();
		await expect(sheet.getByRole('button', { name: /17:00.*Abendpflege/ })).toBeVisible();
		await expect(sheet.getByRole('button', { name: /Einsatz hinzufügen/ })).toHaveCount(7);
	},
);

test.describe('single visit on a phone', () => {
	test.use({ timezoneId: 'Europe/Zurich', hasTouch: true });

	test(
		'edits just the selected visit above the week and returns after saving or discarding',
		{ tag: ['@spitex', '@calendar', '@layout'] },
		async ({ page }, info) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.getByText('Dunkel', { exact: true }).first().click();
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto('/#/spitex?date=2026-11-24');
			const open = page.getByRole('button', { name: 'Wochenplan von Laura Marti bearbeiten' });
			await open.tap();
			const week = page.getByRole('dialog', { name: /Wochenplan/ });
			const single = week.getByRole('button', { name: 'Nur dieser Einsatz' });
			const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
			const title = editor.getByLabel('Tätigkeit', { exact: true });
			await single.tap();
			await expect(title).toHaveValue('Spaziergang');
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await editor.getByLabel('Von', { exact: true }).fill('09:10');
			await title.tap();
			await expect(title).toBeFocused();
			await title.fill('Begleiteter Spaziergang');
			await page.screenshot({ path: info.outputPath('edit-visit-390.png') });
			await editor.getByRole('button', { name: 'Speichern', exact: true }).tap();
			await expect(editor).toBeHidden();
			await expect(week.getByRole('button', { name: /09:10–10:10.*Begleiteter Spaziergang/ })).toBeVisible();
			await expect(week.getByRole('button', { name: /Morgenpflege/ })).toHaveCount(2);
			await single.tap();
			await title.fill('Entwurf');
			await editor.getByRole('button', { name: 'Abbrechen' }).tap();
			await page.getByRole('button', { name: 'Verwerfen', exact: true }).tap();
			await expect(editor).toBeHidden();
			await expect(week).toContainText('Begleiteter Spaziergang');
			await page.keyboard.press('Escape');
			await expect(week).toBeHidden();
			await open.tap();
			await expect(week).toContainText('Begleiteter Spaziergang');
		},
	);
});
