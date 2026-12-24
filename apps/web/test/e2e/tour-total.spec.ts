import { expect, test } from '@playwright/test';
import { dragOnto, signIn } from './helpers.ts';

test.use({ timezoneId: 'Europe/Zurich' });
test.skip(!!process.env.VITE_API_URL, 'Uses the seeded Spitex workspace.');

test(
	'keeps daily totals aligned with the staff filter, open visits and mobile day selection',
	{ tag: ['@spitex', '@calendar'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
		await page.goto('/#/calendar?view=team');
		const total = page.getByRole('status', { name: 'Tagessumme der angezeigten Einsätze' });
		const daniel = page.getByRole('grid', { name: /Daniel Moser/ });
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		await expect(daniel).toBeVisible();
		const initial = '15 Einsätze · 12:15 h geplant · davon 2 offen';
		await expect(total).toHaveText(initial);
		// The first visit is already completed. Only planned work can move back to the open row.
		await expect(daniel.getByRole('button').first()).toHaveAttribute('draggable', 'false');
		const visit = daniel.locator('button[data-entry-id][draggable=true]').first();
		await visit.dblclick();
		await page.getByRole('dialog', { name: 'Termin bearbeiten' }).getByRole('button', { name: 'Abbrechen' }).click();
		await expect(page.getByRole('dialog')).toBeHidden();
		await expect(total).toHaveText(initial);
		await dragOnto(page, visit, open);
		await expect(total).toHaveText(initial.replace('2 offen', '3 offen'));
		await page.getByRole('button', { name: /^Mitarbeitende/ }).click();
		await page.getByRole('menuitemcheckbox', { name: 'Daniel Moser' }).click();
		await page.keyboard.press('Escape');
		await expect(daniel).toHaveCount(0);
		const count = await page.getByRole('grid').locator('[data-entry-id]').count();
		await expect(total).toContainText(count + ' Einsätze');
		await expect(total).toContainText('davon 3 offen');
		await expect(total).not.toContainText('12:15 h');
		const filtered = await total.innerText();
		await page.setViewportSize({ width: 390, height: 844 });
		await expect(total).toHaveText(filtered);
		const days = page.getByRole('group', { name: 'Woche' }).last().getByRole('button');
		await days.last().click();
		await expect(total).toHaveText('0 Einsätze · 0:00 h geplant · davon 0 offen');
		await days.first().click();
		await expect(total).toHaveText(filtered);
	},
);
