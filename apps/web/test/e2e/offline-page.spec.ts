import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
import { layoutProblems } from './layout-probe.ts';

test.skip(!!process.env.VITE_API_URL, 'The service worker is blocked here to stand for one that is not ready yet.');
test.use({ serviceWorkers: 'block' });

for (const width of [1440, 390]) {
	test(
		'explains a page that is not stored for offline use and loads it once online at ' + width + 'px',
		{ tag: ['@shell', '@layout'] },
		async ({ page, context }, info) => {
			await signIn(page);
			await context.setOffline(true);
			await page.getByRole('link', { name: 'Verträge & Vorlagen' }).click();
			await page.setViewportSize({ width, height: 844 });
			const alert = page.getByRole('main').getByRole('alert');
			await expect(alert).toContainText('Diese Seite ist offline noch nicht verfügbar');
			await expect(alert.getByRole('button')).toHaveCount(0);
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await page.screenshot({ path: info.outputPath('offline-' + width + '.png') });
			await context.setOffline(false);
			await alert.getByRole('button', { name: 'Erneut versuchen' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Verträge & Vorlagen' })).toBeVisible();
		},
	);
}
