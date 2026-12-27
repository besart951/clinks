import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'phone search returns to the opener and the workspace menu identifies the active tenant',
	{ tag: ['@shell', '@auth', '@contacts'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 844 });
		const open = page.getByRole('button', { name: 'Suchen', exact: true });
		await open.press('Enter');
		const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
		const input = palette.getByRole('combobox');
		await expect(input).toBeFocused();
		await input.fill('nichtvorhanden9999');
		await expect(palette.getByText('Keine Treffer.')).toBeVisible();
		await input.fill('Anna');
		const result = palette.getByRole('option').filter({ hasText: /Anna/ }).first();
		await expect(palette.getByRole('option').first()).toContainText('Anna');
		await expect(palette.getByRole('option', { name: 'Finanzen' })).toHaveCount(0);
		await expect(result).toBeVisible();
		expect(await result.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
		await page.keyboard.press('Escape');
		await expect(open).toBeFocused();
		const more = page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' });
		await more.click();
		const switcher = page.getByRole('button', { name: 'Arbeitsbereich', exact: true });
		await switcher.click();
		const current = page.getByRole('menuitem', { name: 'Stille Physio', exact: true });
		await expect(current).toHaveAttribute('aria-current', 'true');
		await page.keyboard.press('Escape');
		await expect(switcher).toBeFocused();
		const launch = page.getByRole('button', { name: /Suchen & Aktionen/ });
		await launch.click();
		await expect(input).toBeFocused();
		// Focus alone does not tell us which of the two open dialogs receives the tap.
		await input.click({ timeout: 5000 });
		await input.fill('Anna');
		await expect(result).toBeVisible();
		await result.click({ trial: true, timeout: 5000 });
		await input.press('Escape');
		await expect(launch).toBeFocused();
		await switcher.click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland', exact: true }).click();
		await expect(page.getByRole('main').getByRole('heading', { name: /Guten/ })).toBeVisible();
		await expect(page.getByRole('dialog', { name: 'Hauptnavigation' })).toBeHidden();
		await expect(
			page.getByRole('navigation', { name: 'Schnellnavigation' }).getByRole('link', { name: /Spitex/ }),
		).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	},
);

test('Enter opens a matching contact from the global search', { tag: ['@shell', '@contacts'] }, async ({ page }) => {
	await signIn(page);
	await page.keyboard.press('ControlOrMeta+k');
	const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
	const input = palette.getByRole('combobox');
	await input.fill('Anna');
	await expect(palette.getByRole('option').first()).toContainText('Anna');
	await input.press('Enter');
	await expect(page).toHaveURL(/#\/contacts\//);
	await expect(page.getByRole('heading', { level: 1, name: /Anna/ })).toBeVisible();
});
