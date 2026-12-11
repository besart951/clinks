import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the demo backend; the API has its integration test');

test(
	'opening a patient file or a client file is noted in the activity log',
	{ tag: ['@physio', '@spitex', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
		await expect(page.getByRole('heading', { name: 'Giuseppe Hofer' })).toBeVisible();
		await page.goto('/#/activity');
		const feed = page.getByRole('main');
		await expect(page.getByRole('heading', { name: 'Aktivität' })).toBeVisible();
		await expect(feed.getByText('hat die Akte von «Giuseppe Hofer» geöffnet')).toBeVisible();
		// Returning to the same file within half an hour adds no second line.
		await page.goBack();
		await expect(page.getByRole('heading', { name: 'Giuseppe Hofer' })).toBeVisible();
		await page.goForward();
		await expect(page.getByRole('heading', { name: 'Aktivität' })).toBeVisible();
		await expect(feed.getByText('hat die Akte von «Giuseppe Hofer» geöffnet')).toHaveCount(1);
		// A Spitex client's file is noted the same way.
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex/clients');
		await page
			.getByRole('main')
			.getByRole('link', { name: /Egli|Zaugg|Fischer/ })
			.first()
			.click();
		await expect(page).toHaveURL(/#\/spitex\/clients\/[0-9a-f-]+/);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await page.goto('/#/activity');
		await expect(page.getByRole('heading', { name: 'Aktivität' })).toBeVisible();
		await expect(feed.getByText(/hat die Akte von «.+» geöffnet/).first()).toBeVisible();
	},
);
