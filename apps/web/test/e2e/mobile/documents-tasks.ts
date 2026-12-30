import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function documentsTasksTests() {
	for (const width of [390, 1024, 1440]) {
		test(`fits the file list to its own width at ${width} px`, { tag: '@documents' }, async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/documents');
			const name = page.getByText('Kostengutsprache.txt', { exact: true });
			await expect(name).toBeVisible();
			// The whole name shows: the list takes the width a closed preview would otherwise reserve.
			expect(await name.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true);
			const tops = await page
				.getByRole('group', { name: 'Sortierung' })
				.getByRole('button')
				.evaluateAll((sorters) =>
					sorters
						.filter((sorter) => sorter.getClientRects().length > 0)
						.map((sorter) => sorter.getBoundingClientRect().top),
				);
			expect(tops).toHaveLength(3);
			expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
			const folder = page.getByRole('button', { name: /^Formulare/ }).last();
			expect(
				await folder
					.locator('span')
					.first()
					.evaluate((el) => el.clientWidth >= el.scrollWidth),
			).toBe(true);
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		});
	}

	test('shows one board column at a time on a phone', { tag: '@planner' }, async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/planner');
		const columns = page.getByRole('group', { name: 'Spalten' });
		await expect(columns.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
		await columns.getByRole('button', { name: /^In Arbeit/ }).click();
		await expect(page.getByRole('heading', { level: 2, name: 'In Arbeit' })).toBeInViewport();
		await expect(columns.getByRole('button', { name: /^In Arbeit/ })).toHaveAttribute('aria-pressed', 'true');
		const selected = page
			.getByRole('heading', { level: 2, name: 'In Arbeit' })
			.locator('xpath=ancestor::*[@data-column]');
		await expect
			.poll(() =>
				selected.evaluate((node) =>
					Math.abs(node.getBoundingClientRect().left + node.clientWidth / 2 - window.innerWidth / 2),
				),
			)
			.toBeLessThan(3);
		await expect.poll(() => selected.evaluate((node) => node.clientWidth)).toBeGreaterThan(340);
		await page.getByRole('button', { name: 'Filter', exact: true }).last().click();
		await expect(page.getByRole('dialog').getByText('Alle Prioritäten')).toBeVisible();
		await page.keyboard.press('Escape');
		// By the due date, the tasks are a list by day: seven narrow columns would not fit the titles.
		await page.getByRole('tab', { name: 'Liste' }).click();
		await page
			.getByRole('group', { name: 'Zeitraum' })
			.filter({ visible: true })
			.getByRole('button', { name: 'Monat' })
			.click();
		await expect(page.getByRole('tabpanel').getByRole('button').filter({ hasText: 'Aufgabe' }).first()).toBeVisible();
	});
}
