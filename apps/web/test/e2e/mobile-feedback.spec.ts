import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated settings in the browser demo.');

for (const [width, height] of [
	[320, 844],
	[390, 844],
	[720, 450],
] as const) {
	test(
		'keeps the quick navigation clear of saved messages at ' + width + 'px',
		{ tag: ['@shell', '@settings', '@layout'] },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width, height });
			await page.goto('/#/settings');
			const main = page.getByRole('main');
			const nav = page.getByRole('navigation', { name: 'Schnellnavigation' });
			await main.getByRole('button', { name: 'Stille Physio', exact: true }).click();
			const name = main.getByRole('textbox', { name: 'Firmenname', exact: true });
			await name.fill('Stille Physio ' + width);
			await name.press('Enter');
			const notification = page.locator('[data-sonner-toast]').filter({ hasText: 'Firmenname gespeichert' });
			await expect(notification).toBeVisible();
			await expect
				.poll(async () => {
					const [message, bar] = await Promise.all([notification.boundingBox(), nav.boundingBox()]);
					return (
						!!message &&
						!!bar &&
						message.width > 0 &&
						message.height > 0 &&
						message.y >= 0 &&
						message.y + message.height <= bar.y
					);
				})
				.toBe(true);
			await nav.getByRole('link', { name: 'Kontakte' }).click();
			await expect(page).toHaveURL(/#\/contacts/);
		},
	);
}

test(
	'dismisses a saved message by keyboard and hides the next one automatically',
	{ tag: ['@shell', '@settings', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 700 });
		await page.goto('/#/settings');
		const main = page.getByRole('main');
		const notice = page.locator('[data-sonner-toast]').filter({ hasText: 'Firmenname gespeichert' });
		for (const previous of ['Stille Physio', 'Praxis Nord']) {
			await main.getByRole('button', { name: previous, exact: true }).click();
			const field = main.getByRole('textbox', { name: 'Firmenname', exact: true });
			await field.fill(previous === 'Stille Physio' ? 'Praxis Nord' : 'Praxis West');
			await page.mouse.move(1, 1);
			await field.press('Enter');
			await expect(notice).toBeVisible();
			if (previous === 'Stille Physio') {
				await notice.hover();
				await notice.getByRole('button', { name: 'Schliessen', exact: true }).press('Enter');
			}
			await expect(notice).toHaveCount(0, { timeout: 10000 });
		}
		await expect(main.getByRole('button', { name: 'Praxis West', exact: true })).toBeVisible();
	},
);
