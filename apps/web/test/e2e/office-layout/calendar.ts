import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function calendarTests() {
	for (const width of [1440, 390]) {
		test(
			`switches the calendar's views like tabs and keeps the choice at ${width}px`,
			{ tag: '@calendar' },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/calendar');
				const views = page.getByRole('tablist', { name: 'Ansicht' });
				const calendar = views.getByRole('tab', { name: 'Kalender' });
				await expect(calendar).toHaveAttribute('aria-selected', 'true');
				// Arrow keys move between the tabs; Enter shows the view and puts it in the address.
				await calendar.focus();
				await page.keyboard.press('ArrowRight');
				await expect(views.getByRole('tab', { name: 'Team' })).toBeFocused();
				await expect(calendar).toHaveAttribute('aria-selected', 'true');
				await page.keyboard.press('Enter');
				await expect(views.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
				await expect(page).toHaveURL(/view=team/);
				await expect(page.getByRole('tabpanel').getByText('Offen', { exact: true }).first()).toBeVisible();
				// The period is its own switch; the team view has only the day.
				await expect(page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true })).toHaveCount(0);
				await calendar.click();
				const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
				await units.getByRole('button', { name: 'Monat' }).click();
				await expect(page).toHaveURL(/view=calendar&unit=month/);
				// Phones keep the period beside the filter disclosure.
				if (width === 390) await page.getByRole('button', { name: 'Filter', exact: true }).click();
				// Filters are chips: one's own appointments, the kinds of the workspace's modules.
				const filters = page.getByRole('group', { name: 'Filter' });
				await filters.getByRole('button', { name: 'Nur meine' }).click();
				await expect(page).toHaveURL(/mine=1/);
				await expect(filters.getByRole('button', { name: 'Einsatz' })).toHaveCount(0);
				await filters.getByRole('button', { name: 'Behandlung' }).click();
				await expect(page).toHaveURL(/hide=physio/);
				if (width === 390) {
					await page.getByRole('button', { name: 'Filter', exact: true }).click();
					await expect(page.getByText('Nur meine · Ohne Behandlung')).toBeVisible();
				}
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
				// Back later without an address, the calendar opens as it was left.
				await page.goto('/#/dashboard');
				// The hash can change before the dashboard has replaced the previous calendar.
				await expect(page.getByLabel('Kennzahlen heute', { exact: true })).toBeVisible();
				await page.goto('/#/calendar');
				await expect(
					page
						.getByRole('group', { name: 'Zeitraum' })
						.filter({ visible: true })
						.getByRole('button', { name: 'Monat' }),
				).toHaveAttribute('aria-pressed', 'true');
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`sorts the period's appointments by status on the calendar's board at ${width}px`,
			{
				tag: ['@calendar'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/calendar?view=board&unit=week');
				const filters = page.getByRole('group', { name: 'Filter' });
				// One type at a time: the appointments by their status, the tasks by theirs.
				await expect(filters.getByRole('button', { name: 'Termine' })).toHaveAttribute('aria-pressed', 'true');
				await expect(filters.getByRole('button', { name: 'Aufgaben' })).toHaveAttribute('aria-pressed', 'false');
				const planned = page.getByRole('region', { name: 'Geplant' });
				const confirmed = page.getByRole('region', { name: 'Bestätigt' });
				await expect(page.getByRole('region', { name: 'Erledigt' })).toBeAttached();
				await expect(page.getByRole('region', { name: 'Abgesagt' })).toHaveCount(0);
				const card = planned.getByRole('listitem').first().getByRole('button');
				await expect(card).toContainText(/\d{2}:\d{2}/);
				const name = (await card.locator('.line-clamp-2').innerText()).trim();
				if (width > 768) {
					// Dragged into the next column, the appointment is confirmed, with «Rückgängig».
					const from = (await card.boundingBox())!;
					const to = (await confirmed.getByRole('list').boundingBox())!;
					await page.mouse.move(from.x + 20, from.y + 20);
					await page.mouse.down();
					await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
					await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 12 });
					await page.mouse.up();
				} else {
					// On a phone the keyboard alternative does the same.
					await card.focus();
					await page.keyboard.press('Alt+ArrowRight');
				}
				await expect(page.getByText(/nach «Bestätigt»/)).toBeVisible();
				await expect(confirmed.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible();
				await page.getByRole('button', { name: 'Rückgängig' }).click();
				await expect(planned.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible();
				// Cancelled appointments only on request; a card opens the appointment.
				await filters.getByRole('button', { name: 'Abgesagte' }).click();
				await expect(page.getByRole('region', { name: 'Abgesagt' })).toBeAttached();
				await planned.getByRole('listitem').first().getByRole('button').click();
				await expect(page.getByRole('dialog', { name: 'Termin bearbeiten' })).toBeVisible();
				await page.keyboard.press('Escape');
				// The other type: the tasks' columns.
				await filters.getByRole('button', { name: 'Aufgaben' }).click();
				await expect(page).toHaveURL(/types=tasks/);
				await expect(page.getByRole('region', { name: 'Zu erledigen' })).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	test(
		"reaches the calendar's views by shortcut and search, with the other actions in «⋯»",
		{
			tag: ['@calendar', '@planner', '@shell'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			// One entry in the navigation; the tasks' board is a view of it, reached by `g t` and by search.
			const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
			await expect(navigation.getByRole('link', { name: /^Kalender/ })).toBeVisible();
			await expect(navigation.getByRole('link', { name: /^Aufgaben/ })).toHaveCount(0);
			await page.keyboard.press('g');
			await page.keyboard.press('t');
			await expect(page).toHaveURL(/#\/calendar\?view=board&types=tasks/);
			await page.keyboard.press('g');
			await page.keyboard.press('k');
			await expect(page).toHaveURL(/#\/calendar$/);
			await page.keyboard.press('ControlOrMeta+k');
			const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
			await palette.getByRole('combobox').fill('Aufgaben');
			await palette.getByRole('option', { name: 'Aufgaben', exact: true }).click();
			await expect(page).toHaveURL(/view=board&types=tasks/);
			// One primary action; the online bookings and the other kind of «Neu» sit in «⋯» beside it.
			await page.goto('/#/calendar?view=calendar&unit=week');
			const header = page.getByRole('main');
			await expect(header.getByRole('button', { name: 'Neuer Termin' })).toBeVisible();
			await expect(header.getByRole('link', { name: /^Online-Buchung/ })).toHaveCount(0);
			await header.getByRole('button', { name: /Weitere Aktionen/ }).click();
			await expect(page.getByRole('menuitem', { name: /^Online-Buchung/ })).toBeVisible();
			await page.getByRole('menuitem', { name: 'Neue Aufgabe' }).click();
			await expect(page.getByRole('dialog', { name: 'Neue Aufgabe' })).toBeVisible();
		},
	);

	for (const width of [1440, 390]) {
		test(
			`keeps each page's head on one line, its description behind the «i» at ${width}px`,
			{
				tag: ['@shell', '@calendar'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await signIn(page);
				await page.goto('/#/contacts');
				const title = page.getByRole('heading', { level: 1, name: 'Kontakte' });
				const primary = page.getByRole('button', { name: 'Neuer Kontakt' }).filter({ visible: true }).first();
				await expect(title).toBeVisible();
				// What the page is for opens on demand; the head stays one calm line with the primary action.
				const description = page.getByText('Eine Kundenbasis für alle Module', { exact: false });
				await expect(description).toBeHidden();
				await page.getByRole('button', { name: 'Mehr zu «Kontakte»' }).click();
				await expect(description).toBeVisible();
				await page.keyboard.press('Escape');
				if (width > 768) {
					const [titleBox, primaryBox] = await Promise.all([title.boundingBox(), primary.boundingBox()]);
					expect(Math.abs(titleBox!.y + titleBox!.height / 2 - (primaryBox!.y + primaryBox!.height / 2))).toBeLessThan(
						8,
					);
				}
				// The calendar's views are a segmented switch: in the head beside «Neuer Termin», across the width on a phone.
				await page.goto('/#/calendar?view=calendar&unit=week');
				const views = page.getByRole('tablist', { name: 'Ansicht' });
				await expect(views.getByRole('tab', { name: 'Kalender' })).toHaveAttribute('aria-selected', 'true');
				const viewsBox = (await views.boundingBox())!;
				const heading = (await page.getByRole('heading', { level: 1, name: 'Kalender' }).boundingBox())!;
				if (width > 768) expect(Math.abs(viewsBox.y - heading.y)).toBeLessThan(12);
				else expect(viewsBox.width).toBeGreaterThan(width - 48);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`dresses the calendar's week like the design: week corner, today's circle, initials and tinted chips at ${width}px`,
			{
				tag: ['@calendar'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await signIn(page);
				await page.goto('/#/calendar?view=calendar&unit=week&date=2026-11-23');
				const grid = page.locator('[data-zoom]');
				await expect(grid.getByText('KW 48', { exact: true })).toBeVisible();
				await expect(grid.getByText('Aufg.', { exact: true })).toBeVisible();
				// Each block names its person by initials beside the start; the colour never stands alone.
				const block = page.getByRole('grid').first().getByRole('button').first();
				await expect(block).toContainText(/\d{2}:\d{2}\s*[A-ZÄÖÜ]{2}\b/);
				// Coloured chips are tinted with a dot when pressed; pressing again leaves a hollow ring.
				if (width === 390) await page.getByRole('button', { name: 'Filter', exact: true }).click();
				const filters = page.getByRole('group', { name: 'Filter' }).filter({ visible: true });
				const meetings = filters.getByRole('button', { name: 'Besprechung' });
				await expect(meetings).toHaveAttribute('aria-pressed', 'true');
				await meetings.click();
				await expect(meetings).toHaveAttribute('aria-pressed', 'false');
				await expect(page).toHaveURL(/hide=meeting/);
				await meetings.click();
				if (width > 768) {
					// Beside the period: the density, which sets the zoom it stands for.
					const density = page.getByRole('group', { name: 'Dichte' });
					await expect(density.getByRole('button', { name: 'Standard' })).toHaveAttribute('aria-pressed', 'true');
					await density.getByRole('button', { name: 'Komfort' }).click();
					await expect(grid).toHaveAttribute('data-zoom', '1.75');
					await density.getByRole('button', { name: 'Kompakt' }).click();
					await expect(grid).toHaveAttribute('data-zoom', '1');
					await page.reload();
					await expect(
						page.getByRole('group', { name: 'Dichte' }).getByRole('button', { name: 'Kompakt' }),
					).toHaveAttribute('aria-pressed', 'true');
				}
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [390, 1440]) {
		test('preserves the chosen calendar date and filter at ' + width + 'px', { tag: '@calendar' }, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await signIn(page);
			await page.goto('/#/calendar?view=calendar&unit=month&date=2026-11-24&types=appointments');
			const date = page.locator('button[aria-current="true"]').filter({ hasText: /^24$/ });
			await expect(date).toBeVisible();
			if (width === 390) await page.getByRole('button', { name: /^24\.11\.2026 · \d+ Termine?$/ }).click();
			else await date.click();
			await expect(page).toHaveURL(/unit=day/);
			await page.getByRole('tab', { name: 'Liste', exact: true }).click();
			await expect(page).toHaveURL(/view=list/);
			await expect(page).toHaveURL(/date=2026-11-24/);
			await expect(page).toHaveURL(/types=appointments/);
			await page
				.getByRole('group', { name: 'Zeitraum' })
				.filter({ visible: true })
				.getByRole('button', { name: 'Monat' })
				.click();
			await expect(page).toHaveURL(/unit=month/);
			await expect(page).toHaveURL(/date=2026-11-24/);
			await expect(page).toHaveURL(/types=appointments/);
		});
	}
}
