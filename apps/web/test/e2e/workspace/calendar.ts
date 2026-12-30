import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function calendarTests() {
	test(
		'changes an appointment time by dragging its edge or with Alt + arrows',
		{ tag: '@calendar' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/calendar');
			const appointment = page.locator('[data-grid-column] button').first();
			const before = (await appointment.getAttribute('aria-label'))!;
			const title = before.replace(/^\S+\s/, '');
			// The block reads «08:00–08:30 Leon Brunner, Allgemeine Physiotherapie · Behandlung»; toasts name the patient.
			const who = title.split(', ')[0]!;
			const box = (await appointment.boundingBox())!;
			await appointment.hover();
			const handle = appointment.locator('[data-grid-handle=end]');
			await handle.hover();
			await page.mouse.down();
			await page.mouse.move(box.x + box.width / 2, box.y + box.height + 60, { steps: 4 });
			await expect(appointment).toHaveAttribute('draggable', 'false');
			await page.keyboard.press('Escape');
			await page.mouse.up();
			await expect(appointment).toHaveAttribute('draggable', 'true');
			await expect(appointment).toHaveAttribute('aria-label', before);
			await expect(page.getByText(`Zeit von «${who}`)).toHaveCount(0);
			await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
			await page.mouse.down();
			await page.mouse.move(box.x + box.width / 2, box.y + box.height + 80, { steps: 6 });
			await page.mouse.up();
			await expect(page.getByText(`Zeit von «${who}`)).toBeVisible();
			const resized = page.getByRole('button', { name: title }).first();
			await expect(resized).not.toHaveAttribute('aria-label', before);
			const afterDrag = (await resized.getAttribute('aria-label'))!;
			await resized.focus();
			await page.keyboard.press('Alt+ArrowUp');
			await expect(page.getByRole('button', { name: title }).first()).not.toHaveAttribute('aria-label', afterDrag);
		},
	);

	test(
		'adds an appointment from the start page without leaving it',
		{ tag: ['@calendar', '@shell'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Neuer Termin' }).click();
			const sheet = page.getByRole('dialog');
			await expect(sheet.locator('#a-date')).toBeFocused();
			await sheet.getByLabel('Titel').fill('Rückruf Versicherung');
			await sheet.getByRole('button', { name: 'Speichern' }).click();
			await expect(sheet).toBeHidden();
			await expect(page).toHaveURL(/#\/dashboard/);
		},
	);

	test(
		'offers the calendar basics in every calendar view: hidden weekdays per view and the small calendar',
		{ tag: '@calendar' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/mail');
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			const strip = page.getByRole('group', { name: 'Woche' }).first();
			await expect(strip.getByRole('button')).toHaveCount(7);
			// The planning keeps its tools in one line: the weekdays wait in «⋯».
			await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
			await page.getByRole('menuitemcheckbox', { name: 'Sonntag' }).click();
			await page.keyboard.press('Escape');
			await expect(strip.getByRole('button')).toHaveCount(6);
			await expect(page.getByRole('button', { name: 'So ausgeblendet' })).toBeVisible();

			// The calendar keeps its own days.
			await page.goto('/#/calendar?view=week');
			await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
			await expect(page.getByRole('button', { name: /ausgeblendet/ })).toHaveCount(0);

			// The staff page has the small calendar now too.
			await page.goto('/#/spitex');
			await page
				.getByRole('link', { name: /Daniel Moser/ })
				.first()
				.click();
			await expect(page.getByRole('heading', { name: /^KW \d+ · / })).toBeVisible();
			await page.getByRole('button', { name: 'Weiter', exact: true }).click();
			await page.getByRole('button', { name: 'Heute', exact: true }).click();
			await expect(page.getByRole('heading', { name: /^KW \d+ · / })).toBeVisible();
		},
	);

	test(
		'shows an info card when hovering an appointment and hides it on Escape',
		{ tag: '@calendar' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/calendar?view=week');
			const appointment = page.getByRole('grid').first().getByRole('button').first();
			// The entry shows its start and title only; the end and the rest are in the card.
			await expect(appointment).toHaveText(/^\s*\d{2}:\d{2}\s+\S/);
			await expect(appointment).not.toContainText('–');
			await appointment.hover();
			const card = page.getByRole('tooltip');
			await expect(card).toBeVisible();
			await expect(card.getByRole('term')).toContainText(['Art', 'Zuständig']);
			await expect(card).toContainText('Doppelklick öffnet den Termin.');
			await expect(card.getByRole('link', { name: /in Google Maps öffnen/ })).toHaveAttribute('target', '_blank');
			// Described by the card while it is open, but the button keeps its own role: a double click opens the appointment.
			await expect(appointment).toHaveAttribute('aria-describedby', /^peek-/);
			expect(await appointment.getAttribute('aria-expanded')).toBeNull();
			await page.keyboard.press('Escape');
			await expect(card).toBeHidden();
		},
	);

	test('opens appointments in a dialog on a double click', { tag: '@calendar' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=week');
		const first = page.getByRole('grid').first().getByRole('button').first();
		const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
		// One click only marks the appointment; a double click opens it in a dialog over the calendar.
		await first.click();
		await expect(first).toHaveAttribute('aria-current', 'true');
		await expect(dialog).toBeHidden();
		await first.dblclick();
		await expect(dialog.getByLabel('Datum', { exact: true })).toBeFocused();
		const title = await dialog.getByLabel('Titel').inputValue();
		// Unsaved edits are not dropped silently when closing.
		await dialog.getByLabel('Titel').fill('Geändert');
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Verwerfen' }).click();
		await expect(dialog).toBeHidden();
		// The opened appointment stays marked, and focus returns to it.
		await expect(first).toHaveAttribute('aria-current', 'true');
		await first.dblclick();
		await expect(dialog.getByLabel('Titel')).toHaveValue(title);
		await dialog.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(dialog).toBeHidden();
		// The keyboard has no double click: Enter opens the focused appointment, Escape clears the mark.
		const second = page.getByRole('grid').nth(1).getByRole('button').first();
		await second.focus();
		await page.keyboard.press('Enter');
		await expect(dialog).toBeVisible();
		await dialog.getByRole('button', { name: 'Schliessen' }).first().click();
		await expect(dialog).toBeHidden();
		await second.focus();
		await page.keyboard.press('Escape');
		await expect(second).not.toHaveAttribute('aria-current');
	});

	test(
		'scales the time axis with Ctrl and the mouse wheel, keeping the time under the pointer',
		{ tag: '@calendar' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/calendar?view=week');
			const track = page.getByRole('grid').first();
			const height = async () => (await track.boundingBox())!.height;
			const fitted = await height();
			const box = (await track.boundingBox())!;
			const pointer = { x: box.x + box.width / 2, y: box.y + box.height * 0.6 };
			/** The time under the pointer, as a share of the day. */
			const share = async () => {
				const now = (await track.boundingBox())!;
				return (pointer.y - now.y) / now.height;
			};
			const before = await share();
			// A plain wheel scrolls; with Ctrl it stretches the axis instead of zooming the page.
			await page.mouse.move(pointer.x, pointer.y);
			await page.keyboard.down('Control');
			await page.mouse.wheel(0, -300);
			await page.keyboard.up('Control');
			await expect.poll(height).toBeGreaterThan(fitted * 1.8);
			await expect.poll(share).toBeCloseTo(before, 1);
			expect(await page.evaluate(() => devicePixelRatio)).toBe(1);
			// The day headers stay in view while the stretched day scrolls.
			await page.mouse.wheel(0, 400);
			await expect(page.locator('[data-grid-head]').first()).toBeInViewport();
			// The zoom stays after a reload; the density sets fixed levels again: «Standard» the whole day, «Komfort» more.
			await page.reload();
			await expect.poll(height).toBeGreaterThan(fitted * 1.8);
			const density = page.getByRole('group', { name: 'Dichte' });
			await density.getByRole('button', { name: 'Standard' }).click();
			await expect.poll(height).toBeCloseTo(fitted, 0);
			await density.getByRole('button', { name: 'Komfort' }).click();
			await expect.poll(height).toBeCloseTo(fitted * 1.75, 0);
		},
	);

	test('hides weekdays in week and month view and brings them back', { tag: '@calendar' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=week');
		const heads = page.locator('[data-grid-head]');
		await expect(heads).toHaveCount(7);
		await page.getByRole('button', { name: '«Sa» ausblenden' }).click();
		await page.getByRole('button', { name: '«So» ausblenden' }).click();
		await expect(heads).toHaveCount(5);
		const restore = page.getByRole('button', { name: 'Sa, So ausgeblendet' });
		await expect(restore).toBeVisible();

		// The month view leaves out the same days.
		await page.goto('/#/calendar?view=month');
		await expect(page.getByRole('button', { name: '«Sa» ausblenden' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: '«Mo» ausblenden' })).toBeAttached();
		await restore.click();
		await expect(page.getByRole('button', { name: '«So» ausblenden' })).toBeAttached();
		await expect(restore).toBeHidden();
	});

	test('jumps to a day, week or month from the small calendar', { tag: '@calendar' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=week');
		await page.getByRole('button', { name: 'Datum wählen' }).click();
		const picker = page.getByRole('dialog');
		// A year leads on to its months; a month opens the month view.
		await picker.getByRole('button', { name: 'Jahr', exact: true }).click();
		await picker.getByRole('button', { name: '2027', exact: true }).click();
		await picker.getByRole('button', { name: 'Februar 2027' }).click();
		await expect(picker).toBeHidden();
		await expect(page.getByRole('heading', { level: 2, name: 'Februar 2027' })).toBeVisible();
		await expect(page).toHaveURL(/unit=month/);

		// A week opens the week view; arrow keys move between the weeks.
		await page.getByRole('button', { name: 'Datum wählen' }).click();
		await picker.getByRole('button', { name: 'Woche', exact: true }).click();
		await picker.getByRole('button', { name: /^KW 6,/ }).focus();
		await page.keyboard.press('ArrowDown');
		await expect(picker.getByRole('button', { name: /^KW 7,/ })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('heading', { level: 2, name: '15. Feb. – 21. Feb. 2027' })).toBeVisible();

		// The Spitex day planning jumps to the picked day.
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		// Each person shows the day's load; the week's load is a click away.
		await expect(page.getByText(/^\d+:\d{2} \/ 8:00 h$/).first()).toBeVisible();
		await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
		await expect(page.getByRole('menuitem', { name: 'Wochenauslastung' })).toBeVisible();
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Datum wählen' }).click();
		await picker.getByRole('button', { name: 'Montag, 30. November 2026' }).click();
		await expect(page.getByRole('heading', { level: 2, name: 'Montag, 30. November 2026' })).toBeVisible();
	});

	for (const width of [390, 1440]) {
		test(
			`finds staff by a typo in the appointment picker at ${width}px`,
			{ tag: '@calendar' },
			async ({ page }, testInfo) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.getByRole('button', { name: 'Neuer Termin' }).click();
				const trigger = page.locator('#a-assignee');
				await trigger.click();
				const input = page.getByRole('combobox', { name: 'Suchen', exact: true });
				await input.fill('morian bes');
				const result = page.getByRole('option', { name: 'Besi Morina' });
				await expect(result).toBeVisible();
				const box = await result.boundingBox();
				expect(box!.x).toBeGreaterThanOrEqual(0);
				expect(box!.x + box!.width).toBeLessThanOrEqual(width);
				await testInfo.attach('picker', { body: await page.screenshot(), contentType: 'image/png' });
				await result.click();
				await expect(trigger).toContainText('Besi Morina');
			},
		);
	}
}
