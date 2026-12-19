import { expect, test } from '@playwright/test';
import { signIn, switchAccount } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');
test.use({ timezoneId: 'Europe/Zurich' });
test('explains incomplete campaigns and shows every recipient on a small phone', { tag: '@mail' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 760 });
	await page.goto('/#/mail/campaigns');
	await page.getByRole('button', { name: 'Neue Kampagne' }).click();
	await page.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
	await expect(page.getByText('Der Betreff fehlt.')).toBeVisible();
	await page.getByRole('tab', { name: /^Empfänger/ }).click();
	await expect(page.getByRole('listitem').filter({ hasText: 'Zielgruppe wählen' })).toBeVisible();
	await page.getByRole('tab', { name: 'Inhalt' }).click();
	await page.locator('#cp-name').fill('Organisation'.repeat(12));
	await page.locator('#cp-subject').fill('Kontrolltermin'.repeat(8));
	await page
		.getByRole('checkbox', { name: /Newsletter/ })
		.first()
		.click();
	const preview = page.getByRole('region', { name: 'Vorschau' });
	await expect(preview).toContainText('Kontrolltermin'.repeat(8));
	expect(
		await preview.evaluate(
			(el) => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth + 1,
		),
	).toBe(true);
	await page.getByRole('tab', { name: /^Empfänger/ }).click();
	const address = page.getByText('mia.buehler@example.ch', { exact: true }).first();
	await expect(address).toBeVisible();
	expect(
		await address.evaluate(
			(el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth,
		),
	).toBe(true);
});
test('plans an approved campaign at local time after a demo-only test delivery', { tag: '@mail' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/mail/campaigns');
	await page.getByText('Rückenkurs Frühling').first().click();
	await page.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
	await expect(page.getByText('Wartet auf Freigabe')).toBeVisible();
	const link = page.url();
	await switchAccount(page, 'nicole.weber@stille.ch');
	await page.goto(link);
	await page.getByRole('button', { name: 'Freigeben' }).click();
	await expect(page.getByText('Kampagne freigegeben')).toBeVisible();
	await page.setViewportSize({ width: 320, height: 780 });
	await page.getByRole('tab', { name: /^Prüfung/ }).click();
	const when = page.getByLabel('Zeitpunkt', { exact: true });
	await expect(when).toHaveValue('2026-11-25T09:00');
	await when.fill('');
	const plan = page.getByRole('button', { name: 'Planen', exact: true });
	await expect(plan).toBeDisabled();
	await page.getByRole('button', { name: 'Testmail an mich' }).click();
	await expect(page.getByText('Testmail an nicole.weber@stille.ch geschickt')).toBeVisible();
	await when.fill('2026-11-26T11:15');
	await plan.click();
	await expect(page.getByText('Versand geplant')).toBeVisible();
	await expect(page.getByText('Geplant für', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Jetzt an/ })).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Zurück zum Entwurf' })).toBeVisible();
	await page.getByRole('tab', { name: /^Prüfung/ }).click();
	await expect(page.locator('dd').filter({ hasText: '11:15' })).toBeVisible();
});
