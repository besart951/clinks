import { expect, test, type Page } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function visitSeriesTests() {
	async function openVisitNeed(page: Page) {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex/clients');
		await page.locator('tbody tr').first().click();
		const section = page.getByRole('region', { name: 'Einsatzplanung', exact: true });
		await section.getByRole('button', { name: 'Einsatz planen', exact: true }).click();
		return section;
	}

	test(
		'creates a single visit without a recurring need after turning repetition off',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			const section = await openVisitNeed(page);
			await section.getByLabel('Tätigkeit').fill('Einmaliger Besuch');
			const repeat = section.getByRole('switch', { name: 'Wiederholen' });
			await expect(repeat).not.toBeChecked();
			await expect(section.getByLabel('Abstand')).toHaveCount(0);
			await expect(section.getByLabel('Planen bis')).toHaveCount(0);
			await expect(section.getByRole('status')).toHaveCount(0);
			await section.screenshot({ path: test.info().outputPath('single.png') });
			await repeat.press('Space');
			await section.getByLabel('Abstand').fill('0');
			await section.getByLabel('Abstand').blur();
			await expect(section.getByText(/Gib eine ganze Zahl/)).toBeVisible();
			await repeat.click();
			await expect(section.getByRole('group', { name: 'Wochentage' })).toHaveCount(0);
			await section.getByRole('button', { name: 'Offenen Einsatz anlegen' }).click();
			await expect(section.getByRole('button', { name: 'Einsatz planen' })).toBeVisible();
			await expect(section.getByRole('button', { name: 'Nächsten Zeitraum planen' })).toHaveCount(0);
			await page.goto('/#/spitex?date=2026-11-23');
			await expect(
				page.getByRole('grid', { name: /Offene Einsätze/ }).getByRole('button', { name: /Einmaliger Besuch/ }),
			).toHaveCount(1);
		},
	);

	test(
		'plans alternating weeks on Monday and Thursday and previews an eight-day interval',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			const section = await openVisitNeed(page);
			await section.getByLabel('Tätigkeit').fill('Bewegung');
			await section.getByRole('switch', { name: 'Wiederholen' }).click();
			const interval = section.getByLabel('Abstand');
			const thursday = section.getByRole('button', { name: 'Donnerstag' });
			await thursday.click();
			await interval.fill('2');
			const dates = () =>
				section.locator('time').evaluateAll((nodes) => nodes.map((el) => el.getAttribute('datetime')));
			await expect.poll(dates).toEqual(['2026-11-23', '2026-11-26', '2026-12-07', '2026-12-10']);
			await section.screenshot({ path: test.info().outputPath('fortnight.png') });
			await section.getByText('Tage', { exact: true }).click();
			await interval.fill('8');
			await expect.poll(dates).toEqual(['2026-11-23', '2026-12-01', '2026-12-09', '2026-12-17']);
			await section.screenshot({ path: test.info().outputPath('eight-days.png') });
			await section.getByText('Wochen', { exact: true }).click();
			await interval.fill('2');
			await expect(thursday).toHaveAttribute('aria-pressed', 'true');
			await section.getByRole('button', { name: '4 offene Einsätze anlegen' }).click();
			await expect(section.getByText(/Alle 2 Wochen/)).toBeVisible();
			await section.getByRole('button', { name: 'Nächsten Zeitraum planen' }).click();
			await expect(interval).toHaveValue('2');
			await expect.poll(dates).toEqual(['2026-12-21', '2026-12-24', '2027-01-04', '2027-01-07']);
		},
	);

	test(
		'previews every other day and continues after Sunday on Tuesday',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			const section = await openVisitNeed(page);
			await section.getByLabel('Tätigkeit').fill('Morgendliche Begleitung');
			await section.getByRole('switch', { name: 'Wiederholen' }).click();
			const alternate = section.getByText(/^Tage?$/);
			await alternate.click();
			await section.getByLabel('Abstand').fill('2');
			await expect(section.getByRole('group', { name: 'Wochentage' })).toHaveCount(0);
			await section.getByLabel('Planen bis').fill('2026-12-06');
			await expect(section.getByRole('button', { name: '7 offene Einsätze anlegen' })).toBeEnabled();
			await expect(section.locator('time')).toHaveCount(4);
			await section.getByLabel('Planen bis').fill('2026-11-29');
			for (const width of [1440, 390, 320]) {
				await page.setViewportSize({ width, height: 844 });
				await expect(section.getByRole('button', { name: '4 offene Einsätze anlegen' })).toBeEnabled();
				await expect.poll(() => section.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
				await alternate.evaluate((el) => el.scrollIntoView({ block: 'center' }));
				await page.screenshot({ path: test.info().outputPath('alternate-' + width + '.png') });
				await section.getByRole('status').evaluate((el) => el.scrollIntoView({ block: 'center' }));
				await expect(section.getByRole('status')).toBeInViewport({ ratio: 1 });
			}
			await section.getByRole('button', { name: '4 offene Einsätze anlegen' }).click();
			await expect(section.getByText(/Alle 2 Tage · 09:00/)).toBeVisible();
			await section.getByRole('button', { name: 'Nächsten Zeitraum planen' }).click();
			await expect(section.getByLabel('Abstand')).toHaveValue('2');
			await expect(section.getByLabel('Planen ab')).toHaveValue('2026-12-01');
			await section.getByLabel('Planen bis').fill('2026-12-06');
			await section.getByRole('button', { name: '3 offene Einsätze anlegen' }).click();
			await expect(section.getByRole('button', { name: 'Nächsten Zeitraum planen' })).toBeVisible();
			await page.setViewportSize({ width: 1440, height: 900 });
			const open = page.getByRole('grid', { name: /Offene Einsätze/ });
			const days = page.getByRole('group', { name: 'Woche', exact: true }).first().getByRole('button');
			for (const [week, monday] of ['2026-11-23', '2026-11-30'].entries()) {
				await page.goto('/#/spitex?date=' + monday);
				await expect(days.first()).toHaveText(week === 0 ? /^Mo 23/ : /^Mo 30/);
				for (let day = 0; day < 7; day++) {
					await days.nth(day).click();
					await expect(days.nth(day)).toHaveAttribute('aria-pressed', 'true');
					await expect(open.getByRole('button', { name: /Morgendliche Begleitung/ })).toHaveCount(
						(week * 7 + day) % 2 === 0 ? 1 : 0,
					);
				}
			}
		},
	);

	test(
		'plans a recurring client activity and checks the phone form',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			const section = await openVisitNeed(page);
			await section.getByLabel('Tätigkeit').fill('Einkauf begleiten');
			await section.getByRole('switch', { name: 'Wiederholen' }).click();
			await section.getByLabel('Planen bis').fill('2026-11-29');
			await page.setViewportSize({ width: 320, height: 844 });
			const dayButtons = section.getByRole('group', { name: 'Wochentage' }).getByRole('button');
			await expect(dayButtons).toHaveCount(7);
			await expect
				.poll(() =>
					dayButtons.evaluateAll((buttons) =>
						Math.min(...buttons.map((button) => button.getBoundingClientRect().width)),
					),
				)
				.toBeGreaterThanOrEqual(30);
			await expect
				.poll(() =>
					dayButtons.evaluateAll(
						(buttons) => new Set(buttons.map((button) => button.getBoundingClientRect().top)).size,
					),
				)
				.toBe(1);
			await section.getByText('Notizen und Ankunftsfenster').click();
			await section.getByLabel('Notizen').fill('Gemeinsam die Einkaufsliste mitnehmen.');
			for (const width of [1440, 390, 320]) {
				await page.setViewportSize({ width, height: 844 });
				await expect(section.getByRole('button', { name: '1 offenen Einsatz anlegen' })).toBeEnabled();
				await expect
					.poll(() =>
						section.evaluate((el) =>
							[el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - innerWidth].every(
								(excess) => excess <= 1,
							),
						),
					)
					.toBe(true);
				await section.screenshot({ path: test.info().outputPath('visit-need-' + width + '.png') });
			}
			await section.getByRole('button', { name: '1 offenen Einsatz anlegen' }).click();
			await expect(section.getByText('Einkauf begleiten', { exact: true })).toBeVisible();
			await section.getByRole('button', { name: 'Nächsten Zeitraum planen' }).click();
			await expect(section.getByLabel('Planen ab')).toHaveValue('2026-11-30');
			const clientName = (await page.title()).split(' · ')[0];
			// The plan as a time grid: a phone lists the visits per person instead.
			await page.setViewportSize({ width: 1440, height: 844 });
			await page.goto('/#/spitex?date=2026-11-23');
			const open = page.getByRole('grid', { name: /Offene Einsätze/ });
			// The open visit is listed by the client first; the activity follows as detail.
			await expect(
				open.getByRole('button', { name: new RegExp(`^\\d\\d:\\d\\d–\\d\\d:\\d\\d ${clientName}, Einkauf begleiten`) }),
			).toBeVisible();
		},
	);
	test(
		'guides optional visit details and keeps the mobile save action visible',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			await page.getByRole('button', { name: 'Neuer Einsatz', exact: true }).click();
			const dialog = page.getByRole('dialog', { name: 'Neuer Termin' });
			await expect(dialog.locator('#a-contact')).toHaveText('Klient zuordnen');
			await expect(dialog.locator('#a-window-from')).toHaveCount(0);
			await expect(dialog.locator('#a-notes')).toHaveCount(0);
			await dialog.locator('#a-title').fill('Begleitung');
			await dialog.getByRole('button', { name: 'Notiz ergänzen' }).click();
			await dialog.locator('#a-notes').fill('Treffpunkt am Empfang');
			await dialog.getByRole('button', { name: 'Ankunftsfenster ergänzen' }).click();
			await dialog.locator('#a-window-from').fill('07:30');
			const save = dialog.getByRole('button', { name: 'Speichern' });
			await save.click();
			await expect(dialog.locator('#a-window-to')).toBeFocused();
			await expect(dialog.getByText('Späteste Ankunft eingeben.')).toBeVisible();
			await dialog.locator('#a-window-to').fill('08:30');
			const kind = dialog.getByRole('group', { name: 'Art' });
			await kind.getByText('Besprechung', { exact: true }).click();
			await expect(dialog.locator('#a-window-from')).toHaveCount(0);
			await save.click();
			const confirmation = page.getByRole('dialog', { name: 'Terminart ändern?' });
			await expect(confirmation).toContainText('Ankunftsfenster');
			await confirmation.getByRole('button', { name: 'Abbrechen' }).click();
			await kind.getByText('Einsatz', { exact: true }).click();
			await expect(kind.getByRole('radio', { name: 'Einsatz' })).toBeChecked();
			await expect(dialog.locator('#a-window-from')).toHaveValue('07:30');
			await expect(dialog.locator('#a-notes')).toHaveValue('Treffpunkt am Empfang');
			for (const width of [390, 320]) {
				await page.setViewportSize({ width, height: 844 });
				await expect(save).toBeInViewport({ ratio: 1 });
			}
			await save.click();
			await expect(dialog).toBeHidden();
		},
	);

	test(
		'plans a visit with one click per choice: service, activity, duration, address and assignment',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			await page.getByRole('button', { name: 'Neuer Einsatz', exact: true }).click();
			const dialog = page.getByRole('dialog', { name: 'Neuer Termin' });
			await expect(dialog.getByRole('group', { name: 'Art' }).getByRole('radio', { name: 'Einsatz' })).toBeChecked();
			await expect(dialog.locator('#a-status')).toContainText('Geplant');

			// The client brings the care address along as the location.
			await dialog.locator('#a-contact').click();
			await page.getByRole('option').nth(1).click();
			const location = dialog.getByRole('button', { name: /^Ort ändern: / });
			await expect(location).toContainText('Klientenadresse');

			// The service is one click; its usual activities fill the field.
			const service = dialog.getByRole('group', { name: 'Leistung' });
			await service.getByText('Grundpflege', { exact: true }).click();
			await expect(service.getByRole('radio', { name: 'Grundpflege' })).toBeChecked();
			// The usual activities appear once the field is in use.
			await dialog.getByLabel('Tätigkeit', { exact: true }).focus();
			await dialog.getByRole('button', { name: 'Morgenpflege übernehmen' }).click();
			await dialog.getByRole('button', { name: 'Mobilisation übernehmen' }).click();
			await expect(dialog.getByLabel('Tätigkeit', { exact: true })).toHaveValue('Morgenpflege, Mobilisation');

			// A quick duration sets the end; a new start keeps the duration.
			await dialog.locator('#a-start').fill('08:30');
			await dialog.getByRole('group', { name: 'Dauer' }).getByRole('radio', { name: '45 Min.' }).click();
			await expect(dialog.locator('#a-end')).toHaveValue('09:15');
			await dialog.locator('#a-start').fill('10:00');
			await dialog.locator('#a-start').blur();
			await expect(dialog.locator('#a-end')).toHaveValue('10:45');
			await expect(dialog.getByRole('group', { name: 'Dauer' }).getByRole('radio', { name: '45 Min.' })).toBeChecked();

			await dialog.locator('#a-assignee').click();
			await page.getByRole('option').first().click();
			await dialog.getByRole('button', { name: 'Mir zuweisen' }).click();
			await expect(dialog.locator('#a-assignee')).toContainText('Besi Morina');
			await expect(dialog.getByRole('button', { name: 'Mir zuweisen' })).toHaveCount(0);
			await dialog.getByRole('button', { name: 'Speichern' }).click();
			await expect(dialog).toBeHidden();
		},
	);

	test('discards a recurring visit preview when cancelled', { tag: ['@calendar', '@spitex'] }, async ({ page }) => {
		const section = await openVisitNeed(page);
		await section.getByLabel('Tätigkeit').fill('Entwurf');
		const repeat = section.getByRole('switch', { name: 'Wiederholen' });
		await repeat.click();
		await expect(section.getByRole('status')).toBeVisible();
		await section.getByRole('button', { name: 'Abbrechen' }).click();
		await section.getByRole('button', { name: 'Einsatz planen', exact: true }).click();
		await expect(repeat).not.toBeChecked();
		await expect(section.getByLabel('Abstand')).toHaveCount(0);
		await expect(section.getByLabel('Tätigkeit')).not.toHaveValue('Entwurf');
	});
}
