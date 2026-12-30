import { expect, test } from '@playwright/test';
import { signIn, dragOnto } from '../helpers.ts';

export function spitexPlanTests() {
	test(
		'resizes both planning panes and reclaims calendar space when open visits are collapsed',
		{ tag: '@spitex' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1588, height: 940 });
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');

			const openGrid = page.getByRole('grid', { name: /Offene Einsätze/ });
			await expect(openGrid).toBeVisible();

			const side = page.getByLabel('Breite der Hauptnavigation', { exact: true });
			const panel = page.getByLabel('Breite der offenen Einsätze anpassen', { exact: true });
			// The 24-hour track can scroll independently of the pane, which opens at 06:00.
			const firstX = () => openGrid.evaluate((el) => el.closest('[data-zoom]')!.getBoundingClientRect().left);
			const startingX = await firstX();
			await side.press('ArrowRight');
			await expect.poll(firstX).toBeGreaterThan(startingX);
			const afterSidebar = await firstX();
			const handle = (await panel.boundingBox())!;
			const x = handle.x + handle.width / 2;
			const y = Math.max(handle.y, 0) + 80;
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + 64, y, { steps: 8 });
			await page.mouse.up();
			await expect.poll(firstX).toBeGreaterThan(afterSidebar + 45);
			const expandedX = await firstX();

			const hide = page.getByRole('button', { name: 'Offene Einsätze ausblenden' });
			await page.mouse.move(0, 0);
			await expect(hide).toHaveCSS('opacity', '0');
			await hide.hover();
			await expect(hide).toHaveCSS('opacity', '1');
			await hide.click();
			await expect(panel).toBeHidden();
			await expect.poll(firstX).toBeLessThan(expandedX - 180);
			await page.reload();
			const show = page.getByRole('button', { name: 'Offene Einsätze einblenden' });
			await expect(show).toHaveAttribute('aria-expanded', 'false');
			await show.focus();
			await show.press('Enter');
			await expect(hide).toHaveAttribute('aria-expanded', 'true');
			await expect.poll(firstX).toBeCloseTo(expandedX, 0);
		},
	);

	test(
		'lays the Spitex plan out compactly: people in rows with their load, the week in one strip',
		{ tag: '@spitex' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1588, height: 940 });
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');

			// The plan is the calendar's team view, with the week's release and the new visit at hand.
			await expect(page).toHaveURL(/#\/calendar\?view=team/);
			await expect(page.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
			await expect(page.getByRole('button', { name: /^KW \d+ · (Freigegeben|Entwurf)$/ })).toBeVisible();
			await expect(page.getByRole('button', { name: 'Neuer Einsatz' })).toBeVisible();

			// Time runs left to right by default; the open visits are the first row, with the automatic assignment.
			const rows = page.getByRole('grid');
			await expect(rows.first()).toHaveAccessibleName(/Offene Einsätze/);
			await expect(page.getByRole('button', { name: 'Automatisch zuweisen' })).toBeVisible();
			await expect(page.getByText(/^\d+:\d{2} \/ 8:00 h$/).first()).toBeVisible();
			await expect(page.getByText(/^Woche: \d+:\d{2} h$/).first()).toBeVisible();

			// The week strip picks the day; the open visits per day are read out.
			const days = page.getByRole('group', { name: 'Woche' }).last();
			await expect(days.getByRole('button')).toHaveCount(7);
			await expect(days.getByRole('button', { pressed: true })).toHaveCount(1);
			await days.getByRole('button').nth(1).click();
			await expect(days.getByRole('button').nth(1)).toHaveAttribute('aria-pressed', 'true');

			// The week's load opens beside the plan, with a total per person.
			const more = page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true });
			await more.click();
			await page.getByRole('menuitem', { name: 'Wochenauslastung' }).click();
			const load = page.getByRole('dialog', { name: /Auslastung der Woche · KW \d+/ });
			await expect(load.getByRole('columnheader', { name: 'Total' })).toBeVisible();
			// The week's total, then the workload beside it.
			await expect(load.getByRole('row', { name: /Fatma Yilmaz/ })).toContainText(/\d+:\d{2}\s*\d+ % · \d+:\d{2} h/);
			await page.keyboard.press('Escape');
			await expect(load).toBeHidden();

			// The zoom waits in «⋯»: «Vergrössern» stretches the day, «Ganzer Tag» goes back to it.
			const track = rows.nth(1);
			const width = async () => (await track.boundingBox())!.width;
			const fitted = await width();
			await more.click();
			await page.getByRole('menuitem', { name: 'Vergrössern' }).click();
			await expect.poll(width).toBeGreaterThan(fitted * 1.2);
			await page.getByRole('menuitem', { name: 'Ganzer Tag' }).click();
			await expect.poll(width).toBeCloseTo(fitted, 0);

			// The main navigation still gives the plan its room back.
			const side = page.getByLabel('Breite der Hauptnavigation', { exact: true });
			const left = () => track.evaluate((el) => el.getBoundingClientRect().left);
			const before = await left();
			await side.press('ArrowRight');
			await expect.poll(left).toBeGreaterThan(before);
		},
	);

	test(
		'resizes the staff column down to the avatars and the open visits’ row, with details on hover',
		{ tag: '@spitex' },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			const open = page.getByRole('grid', { name: /Offene Einsätze/ });
			const fatma = page.getByRole('grid', { name: /Fatma Yilmaz/ });
			const staff = page.getByRole('separator', { name: 'Breite der Mitarbeitenden-Spalte anpassen' });
			const row = page.getByRole('separator', { name: 'Höhe der offenen Einsätze anpassen' });
			const height = async () => (await open.boundingBox())!.height;
			const left = async () => (await fatma.boundingBox())!.x;
			const tall = await height();
			const wide = await left();

			// A cancelled drag must not move the staff column or write a new preference.
			const grip = await staff.boundingBox();
			if (!grip) throw new Error('Missing staff column handle');
			const x = grip.x + grip.width / 2,
				y = grip.y + grip.height / 2;
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x - 32, y, { steps: 4 });
			await expect.poll(left).toBeLessThan(wide - 25);
			await page.keyboard.press('Escape');
			await page.mouse.up();
			await expect.poll(left, { timeout: 2500 }).toBeCloseTo(wide, 0);
			await expect(staff).toBeFocused();

			// Taller open row, by keyboard (the same as dragging the line).
			await row.focus();
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('ArrowDown');
			await expect.poll(height).toBeGreaterThan(tall + 30);

			// Narrower staff column: the week goes first, then all but the avatar; hovering shows the rest.
			await staff.focus();
			for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowLeft');
			await expect.poll(left).toBeLessThan(wide - 40);
			await expect(page.getByText(/^Woche: /)).toHaveCount(0);
			await page.keyboard.press('Home');
			await expect(page.getByRole('link', { name: /^Fatma Yilmaz, / })).toHaveText('FY');
			await page.getByRole('link', { name: /^Fatma Yilmaz, / }).hover();
			const tip = page.locator('[data-slot="tooltip-content"]');
			await expect(tip).toContainText('Fatma Yilmaz');
			await expect(tip).toContainText(/Tag: \d+:\d{2} \/ 8:00 h/);
			await expect(tip).toContainText(/Woche: \d+:\d{2} h/);
			await expect(page.getByRole('button', { name: 'Automatisch zuweisen' })).toBeVisible();

			// Both stay as they were left.
			const narrow = await left();
			const taller = await height();
			await page.reload();
			await expect.poll(left).toBeCloseTo(narrow, 0);
			await expect.poll(height).toBeCloseTo(taller, 0);
		},
	);

	test('moves Spitex visits by drag and drop along the rows and in columns', { tag: '@spitex' }, async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 1370 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		const fatma = page.getByRole('grid', { name: /Fatma Yilmaz/ });
		await expect(page.getByRole('button', { name: 'Zeit von links nach rechts' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		// Along a row: back to the open visits removes the assignment.
		const visit = fatma.getByRole('button').first();
		await visit.dblclick();
		const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
		const title = (await editor.locator('#a-contact').innerText()).trim();
		const activity = await editor.getByLabel('Tätigkeit', { exact: true }).inputValue();
		// The demo visits carry an activity from the sheet's suggestions; the plan lists them by the client.
		expect(activity).not.toBe('');
		expect(activity).not.toBe(title);
		await editor.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(editor).toBeHidden();
		const waiting = open.getByRole('button', { name: new RegExp(title) });
		const listed = await waiting.count();
		await dragOnto(page, visit, open);
		await expect(waiting).toHaveCount(listed + 1);

		// In columns (kept in the link), from the list of open visits, by its handle, onto a person.
		await page.getByRole('button', { name: 'Zeit von oben nach unten' }).click();
		await expect(page).toHaveURL(/axis=vertical/);
		const daniel = page.getByRole('grid', { name: /Daniel Moser/ });
		const planned = daniel.getByRole('button', { name: new RegExp(title) });
		const before = await planned.count();
		await dragOnto(page, page.getByTitle(`Ziehen, um «${title}» zuzuweisen`).first(), daniel, { x: 0.5, y: 0.75 });
		await expect(planned).toHaveCount(before + 1);
		await expect(waiting).toHaveCount(listed);
		await planned.first().dblclick();
		await expect(editor.getByLabel('Tätigkeit', { exact: true })).toHaveValue(activity);
		await expect(editor.locator('#a-assignee')).toContainText('Daniel Moser');
	});

	test('uses the drop time for an open visit even outside its arrival window', { tag: '@spitex' }, async ({ page }) => {
		await page.setViewportSize({ width: 1600, height: 900 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		const person = page.getByRole('grid', { name: /Besi Morina/ });
		const visit = page.getByRole('grid', { name: /Offene Einsätze/ }).getByRole('button', { name: /Simon Lüthi/ });
		// «08:00–08:30 Laura Egli, Grundpflege · Morgenpflege»: the client's name comes first.
		const title = (await visit.getAttribute('aria-label'))!.replace(/^\S+ /, '').split(', ')[0]!;
		const band = page.locator('[data-arrival-window]');
		await expect(band).toHaveCount(0);
		// Pointing at an open visit in the list or in the plan marks its window in every row of that day.
		const item = page.getByRole('listitem').filter({ hasText: title }).first();
		await item.hover();
		await expect(band.first()).toBeVisible();
		await page.mouse.move(0, 0);
		await expect(band).toHaveCount(0);
		await visit.hover();
		await expect(band.first()).toBeVisible();
		await expect(page.locator('[data-arrival-label]').first()).toContainText(/Ankunft \d\d:\d\d–\d\d:\d\d/);
		await page.mouse.move(0, 0);
		await expect(band).toHaveCount(0);
		// Move to a free afternoon slot outside the preferred window.
		const row = (await person.boundingBox())!;
		const from = (await visit.boundingBox())!;
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 5 });
		await page.mouse.move(row.x + row.width * 0.65, row.y + row.height / 2, {
			steps: 10,
		});
		await expect(band.first()).toBeVisible();
		const preview = person.locator('[data-drop-preview]');
		await page.mouse.move(row.x + row.width * 0.65, row.y + row.height / 2 + 1);
		const feedback = person.locator('[data-tour-preview]');
		await expect(feedback).toContainText(title);
		await expect(feedback).toContainText('Besi Morina');
		await expect(feedback).toContainText('ausserhalb');
		await expect(feedback).toBeInViewport({ ratio: 1 });
		// A sticky label can cover an otherwise visible, in-viewport preview.
		const bubble = (await feedback.boundingBox())!;
		expect(bubble.x + bubble.width).toBeGreaterThan(row.x + row.width * 0.65);
		expect(bubble.y + bubble.height).toBeLessThan(row.y + row.height / 2);
		const [time] = /\d\d:\d\d/.exec((await preview.textContent())!)!;
		const window = await page.locator('[data-arrival-label]').first().textContent();
		expect(window).not.toContain('–' + time);
		expect(time).toMatch(/^15:(35|40)$/);
		await page.mouse.up();
		await expect(person.getByRole('button').filter({ hasText: title })).toContainText(`${time} ${title}`);
	});

	test('hides staff in the Spitex plan and opens a staff member’s page', { tag: '@spitex' }, async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		await expect(page.getByRole('grid', { name: /Daniel Moser/ })).toBeVisible();
		await page.getByRole('button', { name: /^Mitarbeitende/ }).click();
		await page.getByRole('menuitemcheckbox', { name: 'Daniel Moser' }).click();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('grid', { name: /Daniel Moser/ })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /^Mitarbeitende/ })).toContainText('4 von 5');
		// The name in a column header leads to the person's page, and back.
		await page.getByRole('grid').first().locator('..').getByRole('link', { name: 'Fatma Yilmaz' }).first().click();
		await expect(page.getByRole('heading', { level: 1, name: 'Fatma Yilmaz' })).toBeVisible();
		await expect(page.getByText('Auslastung')).toBeVisible();
		await page.getByRole('link', { name: 'Zurück' }).click();
		await expect(page).toHaveURL(/#\/calendar\?view=team$/);
	});

	test(
		'prints the Spitex plan as PDF and exports it to Excel, by layout, period and people',
		{ tag: '@spitex' },
		async ({ page }, testInfo) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
			await page.getByRole('menuitem', { name: 'Drucken / Exportieren' }).click();
			const dialog = page.getByRole('dialog', { name: 'Drucken / Exportieren' });
			await dialog.getByRole('radio', { name: /^Team-Raster/ }).click();
			await expect(dialog.getByRole('radio', { name: /^Team-Raster/ })).toHaveAttribute('aria-checked', 'true');
			await dialog.getByRole('button', { name: 'Woche' }).click();
			await expect(dialog.getByText(/^KW \d+ · /)).toBeVisible();
			const pdf = page.waitForEvent('download');
			await dialog.getByRole('button', { name: 'PDF herunterladen' }).click();
			const file = await pdf;
			expect(file.suggestedFilename()).toMatch(/^Team-Raster \d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/);
			const bytes = await (await import('node:fs/promises')).readFile((await file.path())!);
			expect(new TextDecoder().decode(bytes.subarray(0, 8))).toBe('%PDF-1.7');
			await file.saveAs(testInfo.outputPath('raster.pdf'));

			// Only some people, the hours of the month, as Excel.
			await dialog.getByRole('radio', { name: /^Stundenauswertung/ }).click();
			await dialog.getByRole('button', { name: 'Monat' }).click();
			await dialog.getByRole('checkbox', { name: /Alle Mitarbeitenden/ }).click();
			await expect(dialog.getByRole('button', { name: 'Excel herunterladen' })).toBeDisabled();
			await dialog.getByRole('checkbox', { name: 'Fatma Yilmaz' }).click();
			const excel = page.waitForEvent('download');
			await dialog.getByRole('button', { name: 'Excel herunterladen' }).click();
			expect((await excel).suggestedFilename()).toMatch(/^Stundenauswertung \d{4}-\d{2}-01_\d{4}-\d{2}-\d{2}\.xlsx$/);
			await (await excel).saveAs(testInfo.outputPath('stunden.xlsx'));
			const tour = page.waitForEvent('download');
			await dialog.getByRole('radio', { name: /^Tourenplan/ }).click();
			await dialog.getByRole('button', { name: 'PDF herunterladen' }).click();
			await (await tour).saveAs(testInfo.outputPath('tour.pdf'));
		},
	);
}
