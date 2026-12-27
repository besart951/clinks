import { test, expect } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the demo admin.');
test(
	'shows the selected role before mobile filters and retains the active search',
	{ tag: ['@settings', '@auth'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signIn(page);
		await page.goto('/#/settings/roles');
		const role = page.locator('#role-form');
		const toggle = role.locator('[aria-controls="rights-filters"]');
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		const search = role.getByLabel('Rechte durchsuchen');
		await expect(search).toBeHidden();
		await toggle.click();
		await search.fill('Kontakte');
		await toggle.click();
		await expect(toggle).toContainText('1 aktiv');
		await expect(role.getByText('Kontakte', { exact: true }).first()).toBeVisible();
		await page.setViewportSize({ width: 1440, height: 900 });
		await expect(search).toHaveValue('Kontakte');
	},
);

test(
	'keeps the protected role and its actions separate beside the settings menu',
	{ tag: ['@settings', '@auth', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/roles');
		const role = page.locator('#role-form');
		const title = role.getByRole('heading', { level: 2, name: /Administrator/ });
		const duplicate = role.getByRole('button', { name: 'Duplizieren' });
		const help = title.getByRole('button');
		await expect(help).toBeVisible();
		for (const width of [1440, 1152, 1024, 768, 390, 320]) {
			await page.setViewportSize({ width, height: 900 });
			await expect
				.poll(async () => {
					const lock = await help.boundingBox();
					const action = await duplicate.boundingBox();
					return lock && action && (lock.x + lock.width <= action.x || lock.y + lock.height <= action.y);
				})
				.toBe(true);
		}
		await page.setViewportSize({ width: 1024, height: 900 });
		await duplicate.click();
		await expect(role.locator('#role-name')).toHaveValue(/Administrator/);
	},
);

test.describe('mobile role actions', () => {
	test.use({ hasTouch: true });

	test(
		'keeps the subscription link whole and both draft actions together',
		{ tag: ['@settings', '@auth', '@layout'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/roles');
			await page.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
			await page.getByRole('menuitemradio', { name: 'English' }).click();
			await page.getByRole('button', { name: 'New role' }).click();
			const role = page.locator('#role-form');
			await role.locator('#role-name').fill('Coordination');
			const link = role.getByRole('link', { name: 'Change subscription' });
			const actions = role.getByRole('region', { name: 'Unsaved changes' });
			const discard = actions.getByRole('button', { name: 'Discard' });
			const save = actions.getByRole('button', { name: 'Save', exact: true });
			const nav = page.locator('[data-mobile-nav]');
			for (const width of [390, 320]) {
				await page.setViewportSize({ width, height: 844 });
				await role.getByRole('switch').last().focus();
				await page.keyboard.press('Tab');
				await expect(link).toBeFocused();
				await expect(link).toBeInViewport({ ratio: 1 });
				const rects = await link.evaluate((a) => [...a.getClientRects()].map((r) => r.height));
				expect(rects).toHaveLength(1);
				expect(rects[0]).toBeGreaterThanOrEqual(32);
				await expect(discard).toBeVisible();
				await expect(save).toBeVisible();
				expect(await discard.evaluate((button) => button.getBoundingClientRect().y)).toBe(
					await save.evaluate((button) => button.getBoundingClientRect().y),
				);
			}
			// Reflow the navigation after the editor is already open.
			await nav.evaluate((bar) => (bar.style.minHeight = '7rem'));
			await expect(nav).toBeVisible();
			await expect
				.poll(async () => {
					const bar = await actions.boundingBox();
					const dock = await nav.boundingBox();
					return !!bar && !!dock && bar.y + bar.height <= dock.y;
				})
				.toBe(true);
		},
	);
});
