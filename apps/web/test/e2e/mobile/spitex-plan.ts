import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function spitexPlanTests() {
	test(
		'shows a care worker’s booked visits on the phone without links to hidden modules',
		{ tag: ['@spitex', '@auth'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 844 });
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			const shortcuts = page.getByRole('navigation', { name: 'Schnellnavigation' });
			await expect(shortcuts.getByRole('link', { name: 'Kalender' })).toBeVisible();
			await expect(shortcuts.locator('a').filter({ hasText: /Finanzen|Physio|Kontakte/ })).toHaveCount(0);
			await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
			const menu = page.getByRole('navigation', { name: 'Hauptnavigation' });
			await expect(menu.getByRole('link', { name: 'Kalender' })).toBeVisible();
			await expect(menu.locator('a').filter({ hasText: /Finanzen|Physio|Kontakte/ })).toHaveCount(0);
		},
	);

	test.describe('touch planning', () => {
		test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

		test(
			'fits the first three own visits above the phone navigation with touch controls',
			{ tag: ['@spitex', '@calendar', '@layout'] },
			async ({ page }) => {
				await signIn(page, 'daniel.moser@spitex-seeland.ch');
				await page.goto('/#/calendar?view=list&mine=1&date=2026-11-23');
				const visits = page.locator('main li').filter({ hasText: /\d+ min/ });
				const nav = page.getByRole('navigation', { name: 'Schnellnavigation' });
				const third = visits.nth(2);
				await expect(third).toContainText('Laura Egli');
				await expect(nav).toBeVisible();
				const limits = await nav.boundingBox();
				const box = await third.boundingBox();
				expect(box!.y + box!.height).toBeLessThanOrEqual(limits!.y);
				for (const target of ['Leistungen erfassen', 'Vitalwerte erfassen']) {
					// The third visit starts later. Only visits that have started offer recording.
					await expect(third.getByRole('button', { name: target })).toHaveCount(0);
					const action = visits.first().getByRole('button', { name: target });
					await expect(action).toBeVisible();
					expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
				}
				const contacts = third.getByRole('button', { name: /^Kontakte/ });
				expect((await contacts.boundingBox())!.height).toBeGreaterThanOrEqual(44);
				await contacts.tap();
				await expect(contacts).toHaveAttribute('aria-expanded', 'true');
			},
		);

		test('opens and collapses the visit list without hover', { tag: '@spitex' }, async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			const hide = page.getByRole('button', { name: 'Offene Einsätze ausblenden' });
			await expect(hide).toHaveCSS('opacity', '1');
			const count = await page.locator('[data-open-count]').innerText();
			await hide.tap();
			const show = page.getByRole('button', { name: 'Offene Einsätze einblenden' });
			await expect(show).toHaveCSS('opacity', '1');
			await expect(show).toContainText(count);
			await show.tap();
			await expect(hide).toHaveAttribute('aria-expanded', 'true');
			await expect(page.getByText('Offene Einsätze', { exact: true }).first()).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
			await page.setViewportSize({ width: 320, height: 800 });
			await hide.tap();
			await expect(show).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
		});

		test(
			'picks the day by tap and keeps the plan inside the screen',
			{ tag: ['@spitex', '@calendar', '@layout'] },
			async ({ page }) => {
				await signIn(page);
				await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
				await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
				await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
				await page.goto('/#/spitex');
				const days = page.getByRole('group', { name: 'Woche' }).first();
				await days.getByRole('button').nth(2).tap();
				await expect(days.getByRole('button').nth(2)).toHaveAttribute('aria-pressed', 'true');
				await expect(page.getByRole('button', { name: 'Automatisch zuweisen' })).toBeVisible();
				// A fitting page can still have a scrolling week that hides the selected weekend.
				const buttons = days.getByRole('button');
				for (const width of [390, 768, 1024, 320]) {
					await page.setViewportSize({ width, height: 844 });
					await expect(buttons).toHaveCount(7);
					for (const day of await buttons.all()) await expect(day).toBeInViewport({ ratio: 1 });
					expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
				}
				await buttons.last().tap();
				await expect(days.getByRole('button', { pressed: true })).toHaveText(/^So 29/);
				await page.getByRole('button', { name: 'Weiter', exact: true }).tap();
				await expect(days.getByRole('button', { pressed: true })).toHaveText(/^Mo 30/);
				await page.getByRole('button', { name: 'Zurück', exact: true }).tap();
				await expect(buttons.last()).toHaveAttribute('aria-pressed', 'true');
				await expect(days.getByRole('button', { pressed: true })).toBeInViewport({ ratio: 1 });
				await expect(buttons.first()).toBeInViewport({ ratio: 1 });
			},
		);

		test(
			"lists each person's visits on a phone, with nothing cut off, and opens a person in a sheet",
			{ tag: '@spitex' },
			async ({ page }) => {
				await signIn(page);
				await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
				await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
				await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
				await page.goto('/#/spitex');
				// No time grid with blocks too small to read: one card per person with the day's visits as a list.
				await expect(page.getByRole('grid')).toHaveCount(0);
				const person = page.getByRole('region', { name: 'Daniel Moser' });
				await expect(person.getByRole('listitem').first()).toBeVisible();
				const cut = await person.evaluate(
					(card) =>
						[...card.querySelectorAll('li button span')].filter((span) => span.scrollWidth > span.clientWidth + 1)
							.length,
				);
				expect(cut).toBe(0);
				// Tools in one row: the period, who is shown and «⋯» with printing and the week's load.
				await page.getByRole('button', { name: 'Weitere Optionen' }).tap();
				await expect(page.getByRole('menuitem', { name: 'Drucken / Exportieren' })).toBeVisible();
				await expect(page.getByRole('menuitem', { name: 'Wochenauslastung' })).toBeVisible();
				await page.keyboard.press('Escape');
				// The person opens with their day and week; a visit opens itself.
				await person.getByRole('button', { name: /Daniel Moser/ }).tap();
				const sheet = page.getByRole('dialog', { name: 'Daniel Moser' });
				await expect(sheet.getByText(/Tag: \d+:\d{2}[\s\S]+Woche: \d+:\d{2}/)).toBeVisible();
				await expect(sheet.getByRole('link', { name: 'Details zu Daniel Moser' })).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(sheet).toHaveCount(0);
				await person.getByRole('listitem').first().getByRole('button').tap();
				await expect(page.getByRole('dialog', { name: 'Termin bearbeiten' })).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
			},
		);
	});
}
