import { expect, test } from '@playwright/test';
import { signIn, switchAccount } from '../helpers.ts';

export function tasksTests() {
	test(
		'adds optional task fields on demand and resets the menu for the next task',
		{ tag: '@planner' },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto('/#/planner?new=1');
			const sheet = page.getByRole('dialog');
			await sheet.getByLabel('Titel', { exact: true }).fill('Koordination Telefonat');
			for (const [label, id] of [
				['Beschreibung', 't-description'],
				['Checkliste', 't-checklist'],
				['Kontakt', 't-contact'],
				['Labels', 't-labels'],
			]) {
				const control = sheet.locator('#' + id);
				await expect(control).toHaveCount(0);
				await sheet.getByRole('button', { name: 'Feld hinzufügen' }).click();
				await page.getByRole('menuitem', { name: label, exact: true }).click();
				await expect(control).toBeFocused();
				const box = (await control.boundingBox())!;
				expect(box.x).toBeGreaterThanOrEqual(0);
				expect(box.x + box.width).toBeLessThanOrEqual(390);
			}
			await expect(sheet.getByRole('button', { name: 'Feld hinzufügen' })).toHaveCount(0);
			await sheet.getByLabel('Beschreibung').fill('Rückruf vorbereiten');
			await sheet.getByRole('button', { name: 'Speichern' }).click();
			await expect(sheet).toBeHidden();
			await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).click();
			await expect(sheet.getByLabel('Beschreibung')).toHaveCount(0);
			await expect(sheet.getByRole('button', { name: 'Feld hinzufügen' })).toBeVisible();
		},
	);

	for (const width of [1440, 390]) {
		test(
			`shows tasks and appointments as text to someone who may only read them at ${width}px`,
			{ tag: ['@planner', '@calendar', '@auth'] },
			async ({ page }) => {
				await page.setViewportSize({ width: 1440, height: 844 });
				await signIn(page);
				// The reception reads the planner anyway; for this test it also only reads the calendar.
				await page.goto('/#/settings/roles');
				await page
					.getByRole('navigation', { name: 'Rollen & Rechte' })
					.getByRole('button', { name: /^Empfang \d/ })
					.click();
				await page.getByRole('radiogroup', { name: 'Kalender' }).getByText('Sehen').click();
				await page
					.getByRole('region', { name: 'Ungespeicherte Änderungen' })
					.getByRole('button', { name: 'Speichern' })
					.click();
				await expect(page.getByText('Rolle gespeichert')).toBeVisible();
				await switchAccount(page, 'nicole.weber@stille.ch');
				await page.setViewportSize({ width, height: 844 });
				const sideways = () => page.evaluate(() => document.documentElement.scrollWidth);

				await page.goto('/#/calendar?view=board&types=tasks');
				await page
					.getByRole('region', { name: 'Zu erledigen' })
					.getByRole('listitem')
					.first()
					.getByRole('button')
					.click();
				await expect(page.getByRole('term').filter({ hasText: /^Priorität$/ })).toBeVisible();
				await expect(page.getByText('Bitte bis zum Fälligkeitsdatum erledigen', { exact: false })).toBeVisible();
				await expect(page.getByText('Unterlagen zusammenstellen')).toBeVisible();
				await expect(page.getByRole('button', { name: 'Nur Ansicht' })).toBeVisible();
				// No locked form: no title field, nothing greyed out, no save button.
				await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveCount(0);
				await expect(page.locator('fieldset[disabled]')).toHaveCount(0);
				await expect(page.getByRole('button', { name: 'Speichern' })).toHaveCount(0);
				expect(await sideways()).toBeLessThanOrEqual(width);

				await page.goto('/#/calendar?view=day');
				await page.getByRole('grid').first().getByRole('button').first().dblclick();
				const dialog = page.getByRole('dialog', { name: 'Termin', exact: true });
				await expect(dialog.getByRole('term').filter({ hasText: /^Datum & Zeit$/ })).toBeVisible();
				await expect(dialog.getByRole('button', { name: 'Nur Ansicht' })).toBeVisible();
				await expect(dialog.getByRole('textbox')).toHaveCount(0);
				await expect(dialog.locator('fieldset[disabled]')).toHaveCount(0);
				await expect(dialog.getByRole('button', { name: 'Schliessen' }).last()).toBeVisible();
				await expect(dialog).toBeInViewport({ ratio: 1 });
				expect(await sideways()).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`shows tasks by their due date in the calendar and on its board at ${width}px`,
			{
				tag: ['@planner', '@calendar'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				// Tasks have no time: in the month and the grid they are chips of their day, in the list rows of it.
				await page.goto('/#/calendar?view=calendar&unit=month');
				const chips = page.getByRole('tabpanel').getByRole('button', { name: /^Aufgabe:/ });
				await expect(chips.first()).toBeVisible();
				if (width === 390) await page.getByRole('button', { name: 'Filter', exact: true }).click();
				const filters = page.getByRole('group', { name: 'Filter' });
				await filters.getByRole('button', { name: 'Aufgaben' }).click();
				await expect(page).toHaveURL(/types=appointments/);
				await expect(chips).toHaveCount(0);
				await filters.getByRole('button', { name: 'Aufgaben' }).click();
				await expect(chips.first()).toBeVisible();
				// A chip opens the task in its window; the calendar stays usable behind it.
				await chips.first().click();
				const window = page.getByRole('dialog', { name: 'Details' });
				await expect(window).toBeVisible();
				await window.getByRole('button', { name: 'Schliessen' }).first().click();
				await expect(window).toHaveCount(0);
				// The planner's address is the calendar's board of tasks, with its columns and «Neue Aufgabe».
				await page.goto('/#/planner');
				await expect(page).toHaveURL(/view=board/);
				await expect(page.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');
				await expect(page.getByRole('region', { name: 'Zu erledigen' })).toBeVisible();
				await expect(
					page.getByRole('button', { name: 'Neue Aufgabe' }).filter({ visible: true }).first(),
				).toBeVisible();
				await expect(page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true })).toHaveCount(0);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [390, 1440]) {
		test(
			'follows the created card and undoes deletion in the task board at ' + width,
			{ tag: '@planner' },
			async ({ page }) => {
				await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
				await signIn(page);
				await page.goto('/#/calendar?view=board&types=tasks');
				await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).filter({ visible: true }).first().click();
				const sheet = page.getByRole('dialog', { name: 'Neue Aufgabe' });
				const title = 'Rückruf Praxis Aare';
				const save = sheet.getByRole('button', { name: 'Speichern' });
				await expect(save).toBeDisabled();
				await sheet.getByLabel('Titel', { exact: true }).fill(title);
				await sheet.getByRole('combobox', { name: 'Status' }).click();
				await page.getByRole('option', { name: 'In Arbeit' }).click();
				await expect(sheet).toContainText('Wird in «In Arbeit» erstellt.');
				await save.click();
				await expect(sheet).toBeHidden();
				const area = page.getByRole('region', { name: 'In Arbeit' });
				const card = area.getByRole('button', { name: title, exact: true });
				await expect(card).toBeInViewport({ ratio: 0.95 });
				await card.click();
				const details = page.getByRole('dialog', { name: 'Details' });
				const status = details.getByRole('combobox', { name: 'Status' });
				await expect(status).toHaveText('In Arbeit');
				if (width === 390)
					expect((await status.boundingBox())!.y).toBeLessThan(
						(await details.getByRole('heading', { name: 'Kommentare' }).boundingBox())!.y,
					);
				const changed = title + ' heute';
				await details.getByLabel('Titel', { exact: true }).fill(changed);
				await details.getByRole('button', { name: 'Speichern' }).click();
				await expect(details.getByRole('heading', { name: changed, exact: true })).toBeVisible();
				await details.getByRole('button', { name: 'Löschen' }).click();
				const confirmation = page.getByRole('dialog', { name: 'Aufgabe löschen?' });
				await expect(confirmation).toContainText(changed);
				await confirmation.getByRole('button', { name: 'Löschen' }).click();
				const updated = area.getByRole('button', { name: changed, exact: true });
				await expect(updated).toHaveCount(0);
				await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
				await expect(updated).toBeInViewport();
				await expect(card).toHaveCount(0);
			},
		);
	}

	test('opens a newly created task without discarding the board search', { tag: '@planner' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=board&types=tasks');
		const search = page.getByRole('searchbox', { name: 'Aufgaben durchsuchen' });
		await search.fill('Hygiene');
		await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).filter({ visible: true }).first().click();
		const sheet = page.getByRole('dialog', { name: 'Neue Aufgabe' });
		const title = 'Leitung anrufen';
		await sheet.getByLabel('Titel', { exact: true }).fill(title);
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		await expect(sheet).toBeHidden();
		const notice = page.getByRole('listitem').filter({ hasText: 'Die aktuellen Filter blenden die neue Aufgabe aus.' });
		await notice.getByRole('button', { name: 'Öffnen' }).click();
		await expect(page.getByRole('dialog', { name: 'Details' }).getByLabel('Titel', { exact: true })).toHaveValue(title);
		await page.keyboard.press('Escape');
		await expect(search).toHaveValue('Hygiene');
		await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0);
	});
}
