import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses demo sign-in.');

test('keeps the compact dark palette separate from light mode', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	const palette = () =>
		page.evaluate(() => {
			const style = getComputedStyle(document.body);
			return ['background', 'card', 'border', 'accent', 'muted-foreground'].map((key) =>
				style.getPropertyValue('--' + key).trim(),
			);
		});
	const light = await palette();
	const root = page.locator('html');
	await page.getByText('Dunkel', { exact: true }).first().click();
	await expect(root).toHaveCSS('color-scheme', 'dark');
	await expect.poll(palette).toEqual(['#000', '#141414', '#333', '#262626', '#b5b5b5']);
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.getByText('Hell', { exact: true }).first().click();
	await expect(root).toHaveCSS('color-scheme', 'light');
	await expect.poll(palette).toEqual(light);
	const chrome = () =>
		page
			.locator('meta[name="theme-color"]')
			.evaluateAll((tags) =>
				tags.find((tag) => matchMedia(tag.getAttribute('media') ?? 'all').matches)?.getAttribute('content'),
			);
	expect(await chrome()).toBe('#18181b');
	await page.setViewportSize({ width: 390, height: 844 });
	expect(await chrome()).toBe('#f4f5fa');
});

test(
	'keeps native contact options readable when the system theme changes',
	{ tag: ['@shell', '@contacts'] },
	async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'light' });
		await signIn(page);
		await page.goto('/#/contacts');
		await page.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Nicole Weber');
		await page.getByRole('link', { name: 'Nicole Weber', exact: true }).click();
		const master = page.getByRole('region', { name: 'Stammdaten', exact: true });
		await master.getByRole('button', { name: 'Deutsch', exact: true }).click();
		const language = master.getByRole('combobox');
		await expect(language).toBeFocused();
		const phone = page.locator('meta[name="theme-color"][media]');
		for (const colorScheme of ['light', 'dark', 'light'] as const) {
			await page.emulateMedia({ colorScheme });
			await expect(language).toHaveCSS('color-scheme', colorScheme);
			await expect(phone).toHaveAttribute('content', colorScheme === 'dark' ? '#000' : '#f4f5fa');
			await expect(language).toHaveValue('de');
		}
		await page.keyboard.press('Escape');
		await expect(language).toHaveCount(0);
	},
);
