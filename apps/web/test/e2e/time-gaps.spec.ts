import { expect, test, type Page } from '@playwright/test';
import { gapWeek } from './time-gap-fixture.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses a synthetic local week with deliberately missing work.');
test.use({ timezoneId: 'Europe/Zurich' });

const gaps = (page: Page) => page.locator('details').filter({ hasText: 'Zeiten prüfen' });
for (const width of [390, 1440]) {
	test(
		'opens a half-day from the weekly checks and removes it on adding work at ' + width,
		{ tag: '@time' },
		async ({ page }) => {
			await gapWeek(page);
			await page.setViewportSize({ width, height: 844 });
			const panel = gaps(page);
			const summary = panel.locator('summary');
			await expect(summary).toHaveText('Zeiten prüfen 3');
			await summary.press('Enter');
			await expect(panel.getByRole('button', { name: /Stempelung offen/ })).toHaveCount(1);
			await expect(panel.getByRole('button', { name: /Arbeitszeit fehlt/ })).toHaveCount(2);
			const half = panel.getByRole('button', { name: /Soll 4:12/ });
			await half.click();
			await expect(page.getByRole('heading', { name: /Dienstag, 17/ })).toBeVisible();
			await expect(page.locator('button[aria-current=date]')).toBeFocused();
			await page.getByRole('button', { name: 'Zeitblock nachtragen' }).click();
			await page.getByLabel('Von', { exact: true }).fill('08:00');
			await page.getByLabel('Bis', { exact: true }).fill('12:12');
			await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			await expect(summary).toHaveText('Zeiten prüfen 2');
			await expect(half).toHaveCount(0);
			await panel.getByRole('button', { name: /Soll 8:24/ }).click();
			await expect(page.getByRole('heading', { name: /Mittwoch, 18/ })).toBeVisible();
			await page.getByRole('button', { name: 'Nächste Woche' }).click();
			await expect(summary).toHaveCount(0);
			await page.getByRole('button', { name: 'Vorherige Woche' }).click();
			await expect(summary).toHaveText('Zeiten prüfen 2');
		},
	);
}
test('filters by team member and focuses the correct day in an approved week', { tag: '@time' }, async ({ page }) => {
	await gapWeek(page);
	await page.getByRole('radio', { name: /Team/ }).click();
	const panel = gaps(page);
	await panel.locator('summary').click();
	const approved = panel.getByRole('button', { name: /Freigegeben/ });
	const name = 'Nicole Weber';
	await expect(approved).toContainText(name);
	await page.setViewportSize({ width: 390, height: 844 });
	await panel.getByRole('combobox', { name: 'Nach Teammitglied filtern' }).click();
	await page.getByRole('option', { name, exact: true }).click();
	await expect(panel.getByRole('listitem')).toHaveCount(1);
	await expect(panel).not.toContainText('Besi Morina');
	await approved.click();
	const sheet = page.getByRole('dialog', { name });
	const selected = sheet.locator('li[aria-current=date]');
	await expect(selected).toContainText('19.');
	await expect(selected).toBeFocused();
	await expect(selected).toBeInViewport();
	await expect(sheet.getByRole('button', { name: 'Zeitblock nachtragen' })).toHaveCount(0);
	await expect(page.getByRole('dialog')).toContainText('Freigegeben');
	await page.keyboard.press('Escape');
	await expect(approved).toBeFocused();
});

test(
	'staff see only their own past gaps and cannot write into a locked week',
	{ tag: ['@time', '@auth'] },
	async ({ page }) => {
		await gapWeek(page, true);
		await expect(page.getByRole('radio', { name: /Team/ })).toHaveCount(0);
		const panel = gaps(page);
		await panel.locator('summary').click();
		await expect(panel.getByRole('combobox')).toHaveCount(0);
		await expect(panel).not.toContainText('Besi Morina');
		await panel
			.getByRole('button', { name: /Arbeitszeit fehlt/ })
			.first()
			.click();
		await expect(page.getByRole('button', { name: 'Zeitblock nachtragen' })).toHaveCount(0);
		await expect(page.getByText(/Diese Woche ist (eingereicht|freigegeben)/)).toBeVisible();
	},
);
