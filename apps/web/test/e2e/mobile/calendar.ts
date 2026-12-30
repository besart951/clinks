import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function calendarTests() {
	test('finds the way around the calendar on a phone', { tag: '@calendar' }, async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/calendar');
		// The calendar view, a day by default, the date in the middle, the week to pick a day from.
		await expect(page.getByRole('tablist', { name: 'Ansicht' }).getByRole('tab', { name: 'Kalender' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
		await expect(units.getByRole('button', { name: 'Tag' })).toHaveAttribute('aria-pressed', 'true');
		const week = page.getByRole('group', { name: 'Woche' });
		await expect(week.getByRole('button')).toHaveCount(7);
		const tomorrow = week.locator('[aria-pressed="true"] + button');
		const name = await tomorrow.getAttribute('aria-label');
		await tomorrow.click();
		await expect(week.getByRole('button', { name: name! })).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByRole('button', { name: 'Heute', exact: true })).toBeVisible();
		await expect(page.getByRole('term').filter({ hasText: 'Geplante Zeit' })).toBeVisible();
		// Nothing scrolls sideways, and a new appointment is a thumb away.
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
		await page.getByRole('button', { name: 'Neuer Termin' }).click();
		await expect(page.getByRole('dialog', { name: 'Neuer Termin' })).toBeVisible();
		await page.keyboard.press('Escape');
		await units.getByRole('button', { name: 'Woche' }).click();
		await expect(page).toHaveURL(/unit=week/);
		await expect(week).toHaveCount(0);
		const days = page.getByRole('region', { name: 'Termine der Woche' });
		const back = page.getByRole('button', { name: 'Vorherige Tage anzeigen' });
		const next = page.getByRole('button', { name: 'Weitere Tage anzeigen' });
		await expect(days).toBeVisible();
		await expect(back).toBeDisabled();
		await expect(page.getByText('Tage 1–2 von 7')).toBeVisible();
		const time = days.getByText('08:00', { exact: true }).first();
		const before = await time.boundingBox();
		const headers = days.locator('[data-grid-head]');
		const firstDay = await headers.first().boundingBox();
		await next.click();
		await expect(page.getByText('Tage 3–4 von 7')).toBeVisible();
		// Native scrolling must settle on a full day, including when using the keyboard.
		await days.press('ArrowRight');
		await expect(page.getByText('Tage 4–5 von 7')).toBeVisible();
		await expect.poll(async () => (await headers.nth(3).boundingBox())?.x).toBeCloseTo(firstDay!.x, 0);
		await days.press('ArrowLeft');
		await expect.poll(async () => (await headers.nth(2).boundingBox())?.x).toBeCloseTo(firstDay!.x, 0);
		await next.click();
		await next.click();
		await expect(next).toBeDisabled();
		await expect(page.getByText('Tage 6–7 von 7')).toBeVisible();
		expect((await time.boundingBox())!.x).toBe(before!.x);
		await back.click();
		await expect(next).toBeEnabled();
	});

	test(
		'keeps the appointment dialog and side sheets inside a phone screen without sideways scrolling',
		{ tag: '@calendar' },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width: 390, height: 800 });
			/** Elements of the open sheet or dialog that scroll sideways. */
			const sideways = () =>
				page.evaluate(() =>
					[...document.querySelectorAll('[data-slot="sheet-content"], [data-slot="dialog-content"]')].flatMap((sheet) =>
						[sheet, ...sheet.querySelectorAll('*')]
							.filter(
								(element) =>
									element.scrollWidth > element.clientWidth + 1 &&
									['auto', 'scroll'].includes(getComputedStyle(element).overflowX),
							)
							.map((element) => element.className),
					),
				);
			await page.goto('/#/calendar?view=day');
			await page.getByRole('grid').first().getByRole('button').first().dblclick();
			const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
			await expect(dialog.getByLabel('Titel')).toBeVisible();
			await expect(dialog).toBeInViewport({ ratio: 1 });
			expect(await sideways()).toEqual([]);
			// Only the form scrolls: the buttons stay in view at the dialog's foot.
			await expect(dialog.getByRole('button', { name: 'Speichern' })).toBeInViewport({ ratio: 1 });
			await page.goto('/#/contacts?new=1');
			await expect(page.getByLabel('Vorname')).toBeVisible();
			expect(await sideways()).toEqual([]);
		},
	);

	test(
		'shows an appointment in a sheet on a tap and opens it from there',
		{ tag: '@calendar' },
		async ({ browser }) => {
			const context = await browser.newContext({
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			});
			const page = await context.newPage();
			await signIn(page);
			await page.goto('/#/calendar?view=day');
			const appointment = page.getByRole('grid').first().getByRole('button').first();
			// The block's second line names the person.
			const name = (await appointment.locator('span.block.font-semibold').first().textContent())?.trim() ?? '';
			const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
			// A finger cannot hover: the tap shows the summary the mouse gets on hover, in a sheet named by the appointment.
			await appointment.tap();
			await expect(appointment).toHaveAttribute('aria-current', 'true');
			const peek = page.getByRole('dialog', { name });
			await expect(peek.getByText('Zuständig')).toBeVisible();
			await expect(editor).toBeHidden();
			// Closing it hands focus back without opening the hover card or widening the page.
			await page.keyboard.press('Escape');
			await expect(peek).toHaveCount(0);
			await page.waitForTimeout(800);
			await expect(page.getByRole('tooltip').filter({ visible: true })).toHaveCount(0);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
			await appointment.tap();
			await peek.getByRole('button', { name: 'Öffnen' }).tap();
			await expect(editor.getByLabel('Titel')).toBeVisible();
			const date = editor.getByLabel('Datum', { exact: true });
			const start = editor.getByLabel('Von', { exact: true });
			const end = editor.getByLabel('Bis', { exact: true });
			for (const field of [date, start, end]) await expect(field).toBeInViewport({ ratio: 1 });
			expect((await date.boundingBox())!.y).toBeLessThan((await editor.getByLabel('Titel').boundingBox())!.y);
			await page.setViewportSize({ width: 320, height: 740 });
			await expect.poll(async () => (await start.boundingBox())!.width).toBeGreaterThan(144);
			expect((await end.boundingBox())!.y).toBeGreaterThan((await start.boundingBox())!.y);
			const footer = editor.locator('[data-slot="dialog-footer"]');
			await expect(footer.getByRole('button', { name: 'Löschen' })).toBeInViewport();
			await expect(footer.getByRole('button', { name: 'Speichern' })).toBeInViewport();
			// Read all three positions in the same animation frame while the dialog settles after resizing.
			const actions = footer.getByRole('button');
			await expect(actions).toHaveCount(3);
			const tops = await actions.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
			expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
			expect(
				await editor.locator('#appointment-form').evaluate((form) => {
					const body = form.parentElement!;
					return body.scrollWidth - body.clientWidth;
				}),
			).toBeLessThanOrEqual(1);
			await page.setViewportSize({ width: 390, height: 844 });
			await date.fill('2026-11-24');
			// A newly inserted conflict warning must leave both time inputs usable.
			await expect(editor.getByRole('alert').filter({ hasText: 'Überschneidung' })).toBeVisible();
			await expect(start).toBeVisible();
			await expect(end).toBeVisible();
			await start.fill('14:05');
			await start.blur();
			await expect(editor.getByText(/24. November 2026/)).toContainText('14:05');
			await editor.getByRole('button', { name: 'Speichern' }).tap();
			await expect(editor).toHaveCount(0);
			await page.goto('/#/calendar?view=week');
			await expect(
				page
					.getByRole('grid')
					.nth(1)
					.getByRole('button', { name: /^14:05/ })
					.first(),
			).toBeVisible();
			await context.close();
		},
	);

	test(
		'gives the calendar the screen on a phone: one row of controls, zoom by pinch or density in «⋯»',
		{ tag: '@calendar' },
		async ({ browser }) => {
			const context = await browser.newContext({
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			});
			const page = await context.newPage();
			await signIn(page);
			for (const view of ['day', 'week']) {
				await page.goto(`/#/calendar?view=${view}`);
				const grid = page.locator('[data-zoom]');
				await expect(grid).toBeVisible();
				// The grid starts in the upper half of the screen.
				expect((await grid.boundingBox())!.y).toBeLessThan(422);
			}
			// The description waits behind the «i», as on every page.
			await expect(page.getByText('Termine, Einsätze und wer wann eingeteilt ist.')).toBeHidden();
			const grid = page.locator('[data-zoom]');
			await expect(grid).toHaveAttribute('data-zoom', '1');
			await page.getByRole('button', { name: 'Weitere Optionen' }).tap();
			await expect(page.getByRole('menuitem', { name: /^Online-Buchung/ })).toBeVisible();
			// The density stands for the zoom: «Komfort» stretches the day, «Standard» fits it into the window again.
			await page.getByRole('menuitemradio', { name: 'Komfort' }).tap();
			await expect(grid).toHaveAttribute('data-zoom', '1.75');
			await page.getByRole('menuitemradio', { name: 'Standard' }).tap();
			await expect(grid).toHaveAttribute('data-zoom', '1');
			await page.keyboard.press('Escape');
			await expect(page.getByRole('menu')).toHaveCount(0);
			// Two fingers spread apart stretch the time axis.
			const box = (await grid.boundingBox())!;
			const x = box.x + box.width / 2;
			const y = box.y + 200;
			const cdp = await context.newCDPSession(page);
			const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', spread: number) =>
				cdp.send('Input.dispatchTouchEvent', {
					type,
					touchPoints:
						type === 'touchEnd'
							? []
							: [
									{ x, y: y - spread, id: 1 },
									{ x, y: y + spread, id: 2 },
								],
				});
			await touch('touchStart', 40);
			for (const spread of [50, 60, 70, 80]) await touch('touchMove', spread);
			await touch('touchEnd', 0);
			await expect.poll(async () => Number(await grid.getAttribute('data-zoom'))).toBeGreaterThan(1.5);
			await context.close();
		},
	);

	test.describe('calendar zoom on a touch screen', () => {
		test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

		test('sets the density from «⋯» with finger-sized items', { tag: '@calendar' }, async ({ page }) => {
			await signIn(page);
			await page.goto('/#/calendar?view=day');
			const grid = page.locator('[data-zoom]');
			// The density has no row of its own on a phone: it waits in «⋯», which stays open while choosing.
			await expect(page.getByRole('group', { name: 'Dichte' })).toBeHidden();
			await page.getByRole('button', { name: 'Weitere Optionen' }).tap();
			const comfort = page.getByRole('menuitemradio', { name: 'Komfort' });
			const standard = page.getByRole('menuitemradio', { name: 'Standard' });
			await expect(standard).toHaveAttribute('aria-checked', 'true');
			for (const item of [comfort, standard]) {
				await expect(item).toBeInViewport();
				// Measured once the menu has finished growing in.
				await expect.poll(async () => (await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
			}
			await comfort.tap();
			await expect(grid).toHaveAttribute('data-zoom', '1.75');
			await expect(comfort).toHaveAttribute('aria-checked', 'true');
			await standard.tap();
			await expect(grid).toHaveAttribute('data-zoom', '1');
		});
	});
}
