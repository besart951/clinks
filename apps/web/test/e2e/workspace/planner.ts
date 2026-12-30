import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function plannerTests() {
	test('adds a task to the board', { tag: '@planner' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=board&types=tasks');
		await page.getByRole('button', { name: 'Aufgabe in «Zu erledigen» hinzufügen' }).click();
		// The field takes the focus: typing right away works.
		await expect(page.getByLabel('Titel eingeben und Enter drücken')).toBeFocused();
		await page.keyboard.type('Prototyp testen');
		await page.keyboard.press('Enter');
		await expect(page.getByRole('region', { name: 'Zu erledigen' }).getByText('Prototyp testen')).toBeVisible();
	});

	test('drags a task to another column and undoes the move', { tag: '@planner' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/planner');
		const todo = page.getByRole('region', { name: 'Zu erledigen' });
		const doing = page.getByRole('region', { name: 'In Arbeit' });
		const card = todo.getByRole('listitem').first();
		const title = (await card.locator('.line-clamp-2').innerText()).trim();
		const from = (await card.boundingBox())!;
		const to = (await doing.getByRole('list').boundingBox())!;
		await page.mouse.move(from.x + 20, from.y + 20);
		await page.mouse.down();
		await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
		await expect(card).toHaveAttribute('data-lifted', '');
		await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 12 });
		await page.mouse.up();
		await expect(doing.getByRole('button', { name: title })).toBeVisible();
		await expect(todo.getByRole('button', { name: title })).toHaveCount(0);
		await expect(page.getByText('Verschoben nach «In Arbeit»')).toBeVisible();
		await page.getByRole('button', { name: 'Rückgängig' }).click();
		await expect(todo.getByRole('button', { name: title })).toBeVisible();
	});

	test('moves a task with Alt + arrow keys', { tag: '@planner' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/planner');
		const todo = page.getByRole('region', { name: 'Zu erledigen' });
		const button = todo.getByRole('listitem').first().getByRole('button');
		const title = (await button.locator('.line-clamp-2').innerText()).trim();
		await button.focus();
		await page.keyboard.press('Alt+ArrowRight');
		const moved = page.getByRole('region', { name: 'In Arbeit' }).getByRole('button', { name: title });
		await expect(moved).toBeFocused();
		await expect(page.getByRole('status').filter({ hasText: `«${title}» in In Arbeit` })).toBeAttached();
	});

	test(
		'edits an existing task in the planner and restores its chosen window placement',
		{ tag: '@planner' },
		async ({ page }, testInfo) => {
			await signIn(page);
			const deepLink = await page.locator('a[href*="/planner/"]').first().getAttribute('href');
			await page.goto('/#/calendar?view=board&types=tasks');
			const row = page.getByRole('region', { name: 'Zu erledigen' }).getByRole('listitem').first().getByRole('button');
			const title = (await row.locator('.line-clamp-2').innerText()).trim();
			await row.click();
			const dialog = page.getByRole('dialog', { name: 'Details' });
			await expect(dialog.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
			// The window does not block the page: the list behind it stays usable.
			await expect(dialog).toHaveAttribute('aria-modal', 'false');
			await expect(page.locator('[data-slot=dialog-overlay]')).toHaveCount(0);
			const save = dialog.getByRole('button', { name: 'Speichern' });
			await expect(save).toBeDisabled();
			await dialog.getByLabel('Beschreibung').fill('Mehr Platz für die Details.');
			await save.click();
			await expect(page.getByText('Aufgabe gespeichert', { exact: true })).toBeVisible();
			await expect(save).toBeDisabled();
			const move = dialog.getByRole('button', { name: /Fenster verschieben/ });
			const left = () => dialog.evaluate((element: HTMLElement) => element.offsetLeft);
			const originalLeft = await left();
			const handle = (await move.boundingBox())!;
			await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
			await page.mouse.down();
			await page.mouse.move(handle.x + handle.width / 2 - 55, handle.y + handle.height / 2 + 12, { steps: 6 });
			await page.mouse.up();
			await expect.poll(left).toBeLessThan(originalLeft - 40);
			await page.screenshot({ path: testInfo.outputPath('planner-floating-desktop.png'), animations: 'disabled' });
			const movedLeft = await left();
			await page.keyboard.press('Escape');
			await expect(dialog).toHaveCount(0);
			await row.click();
			await expect.poll(left).toBe(movedLeft);
			await dialog.getByRole('button', { name: 'Rechts andocken' }).click();
			const viewport = page.viewportSize()!;
			await expect
				.poll(async () => {
					const bounds = (await dialog.boundingBox())!;
					return bounds.x + bounds.width;
				})
				.toBeCloseTo(viewport.width, 0);
			// Docked, the width is dragged at the left edge (here with the keyboard) and the list makes room.
			const edge = page.getByRole('separator', { name: 'Breite des Aufgabenfensters' });
			const width = async () => (await dialog.boundingBox())!.width;
			const docked = await width();
			await edge.focus();
			await page.keyboard.press('ArrowRight');
			await expect.poll(width).toBe(docked - 16);
			await page.setViewportSize({ ...viewport, width: 1100 });
			await expect.poll(width).toBe(460);
			await page.setViewportSize(viewport);
			await expect.poll(width).toBe(docked - 16);
			// Another task opens in the same window while it stays docked.
			const other = page.getByRole('region', { name: 'Zu erledigen' }).getByRole('listitem').nth(1).getByRole('button');
			const otherTitle = (await other.locator('.line-clamp-2').innerText()).trim();
			await other.click();
			await expect(dialog.getByRole('heading', { name: otherTitle, exact: true }).first()).toBeVisible();
			await row.click();
			await expect(dialog.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
			await page.screenshot({ path: testInfo.outputPath('planner-docked-desktop.png') });
			await page.reload();
			await row.click();
			await expect(dialog.getByRole('button', { name: 'Frei platzieren' })).toBeVisible();
			await expect(dialog.getByLabel('Beschreibung')).toHaveValue('Mehr Platz für die Details.');
			await dialog.getByRole('button', { name: 'Frei platzieren' }).click();
			await expect.poll(left).toBe(movedLeft);
			const grip = (await move.boundingBox())!;
			await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
			await page.mouse.down();
			await page.mouse.move(viewport.width - 4, grip.y + grip.height / 2, { steps: 8 });
			await page.mouse.up();
			await expect(dialog.getByRole('button', { name: 'Frei platzieren' })).toBeVisible();
			await page.setViewportSize({ width: 390, height: 844 });
			await expect.poll(async () => (await dialog.boundingBox())!.width).toBeLessThanOrEqual(390);
			await expect(
				page
					.getByRole('region', { name: 'Zu erledigen', includeHidden: true })
					.first()
					.locator('xpath=ancestor::div[contains(@style, "padding-inline-end")][1]'),
			).toHaveCSS('padding-inline-end', '0px');
			await page.screenshot({ path: testInfo.outputPath('planner-phone.png') });
			await dialog.getByLabel('Beschreibung').fill('Noch offen');
			await page.keyboard.press('Escape');
			const confirmation = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
			await confirmation.getByRole('button', { name: 'Abbrechen' }).click();
			await expect(dialog.getByLabel('Beschreibung')).toHaveValue('Noch offen');
			await page.keyboard.press('Escape');
			await confirmation.getByRole('button', { name: 'Verwerfen', exact: true }).click();
			await expect(dialog).toHaveCount(0);
			await page.goto('/#/planner?task=' + deepLink!.split('/').pop());
			await expect(page).toHaveURL(/#\/planner\/[0-9a-f-]+$/);
			await expect(page.getByLabel('Beschreibung')).toBeVisible();
		},
	);
}
