import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');
test('shows unread status, notification order and read history at 320px', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 740 });
	await page.goto('/#/notifications');
	const list = page.getByRole('list', { name: 'Benachrichtigungen' });
	await expect(list.locator('time').first()).toBeVisible();
	const dates = await list.locator('time').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('datetime')));
	expect(dates.length).toBeGreaterThan(1);
	expect(dates).toEqual([...dates].sort().reverse());
	await page.getByRole('tab', { name: 'Ungelesen (3)' }).click();
	await expect(list.getByRole('button', { name: /Ungelesen/ })).toHaveCount(3);
	await page.getByRole('button', { name: 'Alle gelesen' }).click();
	await expect(page.getByText('Alle Benachrichtigungen sind gelesen.').first()).toBeVisible();
	await expect(page.getByRole('link', { name: 'Meldungen', exact: true })).toBeVisible();
	await page.getByRole('tab', { name: 'Alle', exact: true }).click();
	await expect(list.getByRole('button')).toHaveCount(dates.length);
	await expect(list.getByRole('button', { name: /Ungelesen/ })).toHaveCount(0);
});
test(
	'wraps a long new activity, distinguishes no results and clears the search',
	{ tag: ['@contacts', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		const long = 'Muster'.repeat(10);
		await page.goto('/#/contacts?new=1');
		await page.getByLabel('Nachname').fill(long);
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText(long);
		await page.setViewportSize({ width: 320, height: 820 });
		await page.goto('/#/activity');
		const item = page.getByRole('listitem').filter({ hasText: long }).first();
		await expect(item).toBeVisible();
		expect(
			await item.evaluate(
				(el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth,
			),
		).toBe(true);
		const search = page.getByRole('searchbox', { name: 'Aktion oder Objekt' });
		await search.fill('KeinTreffer-012345');
		await expect(page.getByText(/Für diese Suche/)).toBeVisible();
		await page.getByRole('button', { name: 'Filter zurücksetzen' }).click();
		await expect(search).toHaveValue('');
		await expect(item).toBeVisible();
	},
);
test('opens help by keyboard and keeps all three sections reachable on phones', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 740 });
	await page.goto('/#/help');
	const summary = page.getByText('Wie lade ich mein Team ein?', { exact: true });
	await summary.press('Enter');
	const answer = page.getByText(/Unter Einstellungen → Team/);
	await expect(answer).toBeVisible();
	await summary.press('Space');
	await expect(answer).toBeHidden();
	for (const name of ['Neuigkeiten', 'Rechtliches', 'Häufige Fragen']) {
		const tab = page.getByRole('tab', { name });
		await tab.click();
		await expect(tab).toHaveAttribute('aria-selected', 'true');
		expect(
			await tab.evaluate((el) => {
				const row = el.closest('[role=tablist]')!.getBoundingClientRect();
				const item = el.getBoundingClientRect();
				return (
					item.top >= row.top &&
					item.bottom <= row.bottom &&
					item.left >= row.left &&
					item.right <= Math.min(row.right, innerWidth) &&
					el.scrollWidth <= el.clientWidth + 1
				);
			}),
		).toBe(true);
	}
});

test('lets a phone retry a failed update before offering to reload', { tag: '@shell' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await signIn(page);
	await page.route('**/_app/version.json*', (route) => route.fulfill({ json: { version: 'next' } }));
	// Fail just the first lookup. The retry uses the browser registration again.
	await page.evaluate(() => {
		const workers = navigator.serviceWorker;
		const getRegistration = workers.getRegistration.bind(workers);
		workers.getRegistration = async () => {
			workers.getRegistration = getRegistration;
			throw new Error('Offline');
		};
	});

	await page.clock.fastForward(305_000);
	const status = page.getByRole('status').filter({ hasText: 'Update fehlgeschlagen.' });
	const retry = status.getByRole('button', { name: 'Erneut versuchen' });
	await expect(retry).toBeVisible();
	await expect(status.getByText('Du kannst weiterarbeiten.')).toBeVisible();
	const header = (await page.locator('.workspace-header').boundingBox())!;
	expect((await status.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
	const reload = page.getByRole('button', { name: 'Neu laden', exact: true });
	await expect(reload).toHaveCount(0);
	await retry.press('Enter');
	await expect(reload).toBeFocused();
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Besi');
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	await Promise.all([page.waitForEvent('domcontentloaded'), reload.press('Space')]);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Besi');
	await expect(reload).toHaveCount(0);
});
