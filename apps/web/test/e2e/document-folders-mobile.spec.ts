import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'many folders leave files in reach and reopen by keyboard without losing folder actions',
	{ tag: '@documents' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/documents');
		const tree = page.getByRole('navigation', { name: 'Ordner', exact: true });
		await expect(tree).toBeVisible();
		const longName = 'KrankenkassenkorrespondenzNovember2026UndLeistungsabrechnungen';
		for (const label of ['Pflegeplanung', 'Verordnungen', longName]) {
			await page.getByRole('button', { name: 'Neuer Ordner' }).first().click();
			const input = tree.getByRole('textbox');
			await input.fill(label);
			await input.press('Enter');
			await expect(tree.getByRole('button', { name: label, exact: true })).toBeVisible();
		}
		const path = page.getByRole('navigation', { name: 'Ordnerpfad' });
		const treeBox = await tree.boundingBox();
		expect(treeBox!.x + treeBox!.width).toBeLessThan((await path.boundingBox())!.x);
		await page.setViewportSize({ width: 320, height: 844 });
		const toggle = page.getByRole('button', { name: /^Ordner \(/ });
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		const file = page.getByText('Kostengutsprache.txt', { exact: true });
		await expect(file).toBeInViewport();
		await toggle.focus();
		await page.keyboard.press('Enter');
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
		expect(await fits()).toBe(true);
		await page.getByRole('button', { name: 'Aktionen für «Pflegeplanung»' }).click();
		await expect(page.getByRole('menuitem', { name: 'Umbenennen' })).toBeVisible();
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: new RegExp('^' + longName) }).click();
		await expect(path).toContainText(longName);
		expect(await fits()).toBe(true);
		await path.getByRole('button', { name: 'Alle Dateien' }).click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(file).toBeVisible();
	},
);
