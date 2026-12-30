import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function touchFormsTests() {
	test(
		'reaches every finance page and clears the named invoice filter on a narrow phone',
		{ tag: '@finance' },
		async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 740 });
			await signIn(page);
			await page.goto('/#/finance');
			const nav = page.getByRole('navigation', { name: 'Finanzen' });
			await expect(nav.getByRole('link')).toHaveCount(4);
			for (const link of await nav.getByRole('link').all()) await expect(link).toBeInViewport({ ratio: 1 });
			await page.getByRole('button', { name: 'Anzeigen', exact: true }).click();
			const clear = page.getByRole('button', { name: 'Filter «Zur Mahnung fällig» entfernen' });
			await expect(clear).toContainText('Zur Mahnung fällig');
			await clear.click();
			await expect(clear).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Anzeigen', exact: true })).toBeVisible();
			for (const name of ['Zahlungseingang', 'Ausgaben', 'Buchhaltung', 'Rechnungen']) {
				const link = nav.getByRole('link', { name, exact: true });
				await link.click();
				await expect(link).toHaveAttribute('aria-current', 'page');
			}
		},
	);

	test.describe('Touch forms', () => {
		test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

		test(
			'keeps the invoice and toast above the navigation when only the bottom inset changes',
			{ tag: ['@finance', '@shell', '@layout'] },
			async ({ page }) => {
				// A reduced-motion transition can still finish after the navigation is measured.
				await page.emulateMedia({ reducedMotion: 'reduce' });
				await signIn(page);
				await page.goto('/#/finance/invoices/new');
				const nav = page.locator('[data-mobile-nav]');
				const actions = page.locator('[data-invoice-actions]');
				await expect(actions).toBeVisible();
				await page.evaluate(() => document.fonts.ready);
				// Change the padding and the minimum together, just as env(safe-area-inset-bottom) does.
				// The content box, viewport and scroll position stay the same.
				for (const inset of [0, 34, 0]) {
					await nav.evaluate((node, pixels) => {
						node.style.paddingBlockEnd = pixels + 'px';
						node.style.minBlockSize = 'calc(4rem + ' + pixels + 'px)';
					}, inset);
					await expect
						.poll(() =>
							actions.evaluate((bar) => {
								const nav = document.querySelector('[data-mobile-nav]')!.getBoundingClientRect();
								const { top, bottom } = bar.getBoundingClientRect();
								const lift = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--action-bar'));
								return Math.max(Math.abs(bottom - nav.top), Math.abs(lift - (Math.ceil(innerHeight - top) + 8)));
							}),
						)
						.toBeLessThanOrEqual(1);
				}
			},
		);

		test(
			'matches touch heights for plain fields, units and searchable filters',
			{ tag: '@finance' },
			async ({ page }) => {
				await signIn(page);
				await page.goto('/#/finance/invoices/new');
				const days = page.getByLabel('Zahlungsfrist', { exact: true });
				const price = page.getByLabel('Preis CHF').first();
				await expect(days).toHaveValue('30');
				for (const input of [days, price]) {
					await expect(input).toBeVisible();
					const box = await input.evaluate((node) => ({
						control: node.clientHeight,
						field: node.closest('[data-slot="input-group"]')?.getBoundingClientRect().height,
					}));
					expect(box.field).toBeGreaterThanOrEqual(40);
					expect(box.control).toBeGreaterThanOrEqual(38);
				}
				await price.tap();
				await expect(price).toBeFocused();

				await page.setViewportSize({ width: 720, height: 450 });
				await page.goto('/#/finance/expenses');
				const status = page.getByRole('combobox', { name: 'Status', exact: true });
				const category = page.getByRole('combobox', { name: 'Kategorie', exact: true });
				await expect(category).toBeVisible();
				const height = await status.evaluate((el) => el.clientHeight);
				expect(height).toBeGreaterThanOrEqual(38);
				expect(await category.evaluate((el) => el.clientHeight)).toBe(height);
				await category.tap();
				await expect(category).toHaveAttribute('aria-expanded', 'true');
			},
		);
	});
}
