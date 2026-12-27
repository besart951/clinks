import { expect, test } from '@playwright/test';
import { copyFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

for (const width of [390, 1440]) {
	test(
		`opens a single file offline and keeps its session at ${width}px`,
		{ tag: ['@auth', '@shell', '@calendar'] },
		async ({ page }, info) => {
			// Only the HTML file travels to a reviewer. No neighbouring build assets or preview server.
			const html = info.outputPath('CLinks.html');
			await copyFile(new URL('../../build-artifact/index.html', import.meta.url), html);
			const url = pathToFileURL(html).href;
			const errors: string[] = [];
			page.on('pageerror', (error) => errors.push(error.message));
			page.on('request', (request) => {
				if (/^https?:/.test(request.url())) errors.push(request.resourceType());
			});
			await page.setViewportSize({ width, height: 844 });
			await page.clock.install({ time: new Date('2026-11-23T09:00:00Z') });
			await page.goto(url + '#/login');
			await page.getByLabel('E-Mail-Adresse').fill('besi@stille.ch');
			await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
			await page.getByRole('button', { name: 'Anmelden' }).click();
			await expect(page.getByRole('heading', { level: 1 })).toContainText('Besi');
			await page.goto(url + '#/calendar');
			await page.reload();
			await expect(page.getByRole('tab', { name: 'Kalender', exact: true })).toHaveAttribute('aria-selected', 'true');
			expect(errors).toEqual([]);
		},
	);
}
