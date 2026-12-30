import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function spitexPlanTests() {
	for (const width of [1440, 390]) {
		test(
			`plans Spitex visits in the calendar's team view at ${width}px`,
			{ tag: ['@spitex', '@calendar'] },
			async ({ page }) => {
				await page.setViewportSize({ width: 1440, height: 900 });
				await signIn(page);
				await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
				await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
				await page.setViewportSize({ width, height: 900 });
				// An old link to the planning lands in the team view, on its day.
				await page.goto('/#/spitex?date=2026-11-24');
				await expect(page).toHaveURL(/#\/calendar\?.*view=team/);
				await expect(page.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
				await expect(page.getByText('Offene Einsätze').first()).toBeVisible();
				await expect(
					page.getByRole('button', { name: 'Neuer Einsatz' }).filter({ visible: true }).first(),
				).toBeVisible();
				// The day of the plan carries over to the calendar view.
				await page.getByRole('tab', { name: 'Kalender' }).click();
				await expect(page).toHaveURL(/view=calendar/);
				// Spitex keeps its records: clients, services, time; the planning is no section of its own any more.
				await page.goto('/#/spitex/clients');
				const sections = page.getByRole('navigation', { name: 'Spitex', exact: true });
				await expect(sections.getByRole('link', { name: 'Klient:innen' })).toHaveAttribute('aria-current', 'page');
				await expect(sections.getByRole('link', { name: 'Planung' })).toHaveCount(0);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`lists the period's appointments day by day in the calendar's list view at ${width}px`,
			{ tag: '@calendar' },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/calendar?view=list&unit=week');
				await expect(page.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
				// The list reads by the day, the week or the month; no time grid, no zoom.
				const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
				await expect(units.getByRole('button', { name: 'Woche' })).toHaveAttribute('aria-pressed', 'true');
				await expect(page.getByRole('grid')).toHaveCount(0);
				// Each day with its count, each appointment a row naming the person first; a row opens the appointment.
				const panel = page.getByRole('tabpanel');
				await expect(panel.getByRole('heading', { level: 3 }).first()).toContainText(/\d+ Termine?$/);
				const row = panel.getByRole('listitem').getByRole('button').first();
				await expect(row).toContainText(/\d{2}:\d{2}/);
				await row.click();
				await expect(page.getByRole('dialog')).toBeVisible();
				await page.keyboard.press('Escape');
				await units.getByRole('button', { name: 'Monat' }).click();
				await expect(page).toHaveURL(/view=list&unit=month/);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);

		test(
			`shows care staff their own visits in the calendar's grid and list at ${width}px`,
			{ tag: ['@spitex', '@calendar'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page, 'daniel.moser@spitex-seeland.ch');
				// Without the team calendar: the list first, the grid beside it, always only the own visits.
				await page.goto('/#/calendar?date=2026-11-16');
				const views = page.getByRole('tablist', { name: 'Ansicht' });
				await expect(views.getByRole('tab')).toHaveText(['Kalender', 'Liste']);
				await expect(views.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
				await expect(page.getByRole('group', { name: 'Filter' })).toHaveCount(0);
				await views.getByRole('tab', { name: 'Kalender' }).click();
				await expect(page).toHaveURL(/view=calendar/);
				// The grid by the day or the week; the month stays with the list.
				const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
				await expect(units.getByRole('button')).toHaveText(['Tag', 'Woche']);
				await units.getByRole('button', { name: 'Woche' }).click();
				const visit = page.getByRole('grid').first().getByRole('button').first();
				await expect(visit).toBeVisible();
				// Read-only: no new visit, and a visit opens its day in the list with what to record.
				await expect(page.getByRole('button', { name: /Neuer (Termin|Einsatz)/ })).toHaveCount(0);
				await visit.dblclick();
				await expect(views.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
				await expect(page).toHaveURL(/view=list&unit=day/);
				await expect(page.getByRole('button', { name: 'Leistungen erfassen' }).first()).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	test(
		"takes an open Spitex visit from the calendar's board and gives it back",
		{ tag: ['@spitex', '@calendar'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/calendar?view=board&unit=week');
			const open = page.getByRole('region', { name: 'Offen' });
			const card = open.getByRole('listitem').first().getByRole('button');
			await expect(card).toContainText('niemand zugewiesen');
			const name = (await card.locator('.line-clamp-2').innerText()).trim();
			// Out of «Offen» into the plan: whoever moves it takes the visit.
			await card.focus();
			await page.keyboard.press('Alt+ArrowRight');
			const planned = page.getByRole('region', { name: 'Geplant' });
			const taken = planned.getByRole('button', { name: new RegExp(name) }).first();
			await expect(taken).toContainText('Besi Morina');
			await expect(page.getByText(/nach «Geplant»/)).toBeVisible();
			// Back into «Offen»: the assignment goes.
			await taken.focus();
			await page.keyboard.press('Alt+ArrowLeft');
			await expect(open.getByRole('button', { name: new RegExp(name) }).first()).toContainText('niemand zugewiesen');
		},
	);

	test(
		'marks open Spitex visits in the calendar orange with «Offen»',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/calendar?view=calendar&unit=week&date=2026-11-23');
			await expect(page.getByRole('grid').getByRole('button').filter({ hasText: 'Offen' }).first()).toBeVisible();
		},
	);

	for (const width of [1440, 390]) {
		test(
			`switches the field beside the calendar's title and keeps the view at ${width}px`,
			{
				tag: ['@calendar', '@spitex', '@shell'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await signIn(page);
				await page.goto('/#/calendar?view=list&unit=week&date=2026-11-23');
				const field = page.getByRole('group', { name: 'Fachbereich' });
				await expect(field.getByRole('button', { name: 'Physio' })).toHaveAttribute('aria-pressed', 'true');
				// The other field is the person's other workspace: the switch goes there and stays in the same view.
				await field.getByRole('button', { name: 'Spitex' }).click();
				await expect(page.getByText('Du arbeitest jetzt in Stille Spitex Seeland.')).toBeVisible();
				await expect(
					page.getByRole('group', { name: 'Fachbereich' }).getByRole('button', { name: 'Spitex' }),
				).toHaveAttribute('aria-pressed', 'true');
				await expect(page).toHaveURL(/view=list&unit=week/);
				await expect(page.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	test(
		'shows no field switch to someone who works in one field',
		{ tag: ['@calendar', '@spitex'] },
		async ({ page }) => {
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			await page.goto('/#/calendar');
			await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
			await expect(page.getByRole('group', { name: 'Fachbereich' })).toHaveCount(0);
		},
	);
}
