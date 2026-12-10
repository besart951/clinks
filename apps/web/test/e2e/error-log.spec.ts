import { expect, test } from '@playwright/test';

test.skip(!!process.env.VITE_API_URL, 'Exercises the demo backend; the API has its integration test');

test(
	'an unhandled error reaches the error log of the backoffice',
	{ tag: ['@settings', '@shell'] },
	async ({ page }) => {
		await page.goto('/');
		await page.evaluate(() => localStorage.clear());
		await page.goto('/#/login');
		await expect(page.getByLabel('E-Mail-Adresse')).toBeVisible();
		// Before anyone is signed in: a fault nothing catches, twice, and a rejected promise nobody handles.
		await page.evaluate(() => {
			for (let i = 0; i < 2; i++) setTimeout(() => void (undefined as unknown as { name: string }).name);
			void Promise.reject(new RangeError('Invalid time value'));
		});
		// The platform's super administrator of the demo lands in the backoffice, which keeps the log for this start.
		await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
		await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page).toHaveURL(/#\/admin/);
		const log = page.getByRole('region', { name: 'Fehlerprotokoll' });
		await expect(log.getByText('RangeError: Invalid time value', { exact: true })).toBeVisible();
		const fault = log.getByRole('row').filter({ hasText: /TypeError: .*undefined/ });
		await expect(fault).toHaveCount(1);
		await expect(fault).toContainText('/login');
		// The stack opens under the message.
		await fault.locator('summary').click();
		await expect(fault.locator('pre')).toBeVisible();
		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
		}
	},
);
