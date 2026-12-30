import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function insightsTests() {
	test('marks only deviations with a badge', { tag: ['@finance', '@settings', '@time'] }, async ({ page }) => {
		await signIn(page);
		const pill = (text: string) => page.locator('main span.rounded-full', { hasText: new RegExp(`^${text}$`) });
		await page.goto('/#/finance');
		await expect(page.getByRole('cell', { name: 'Bezahlt', exact: true }).first()).toBeVisible();
		await expect(pill('Bezahlt')).toHaveCount(0);
		await expect(pill('Überfällig').filter({ visible: true }).first()).toBeVisible();
		await page.goto('/#/finance/expenses');
		await expect(page.getByRole('cell', { name: 'Verbucht', exact: true }).first()).toBeVisible();
		await expect(pill('Verbucht')).toHaveCount(0);
		await page.goto('/#/settings/team');
		await expect(pill('Aktiv')).toHaveCount(0);
		await page.goto('/#/time');
		await expect(page.getByText('Ausgestempelt')).toHaveCount(0);
	});

	test(
		'keeps help behind an «i» that opens on click, tap and keyboard',
		{ tag: ['@settings', '@finance', '@planner', '@calendar'] },
		async ({ page }) => {
			await signIn(page);
			for (const width of [1440, 390]) {
				await page.setViewportSize({ width, height: 844 });
				await page.goto('/#/settings/roles');
				await expect(page.getByText('Administrator und Benutzer sind geschützt.', { exact: false })).toBeHidden();
				const info = page.getByRole('button', { name: 'Mehr zu «Rollen & Rechte»' });
				await expect(info).toHaveAttribute('aria-expanded', 'false');
				await info.click();
				const tip = page.getByRole('tooltip');
				await expect(tip).toContainText('Administrator und Benutzer sind geschützt.');
				await expect(info).toHaveAttribute('aria-expanded', 'true');
				const box = (await tip.boundingBox())!;
				expect(box.x).toBeGreaterThanOrEqual(0);
				expect(box.x + box.width).toBeLessThanOrEqual(width);
				// The click also counts as hover interest; let its delay run out so it cannot reopen the hint later.
				await page.waitForTimeout(500);
				await page.keyboard.press('Escape');
				await expect(tip).toBeHidden();
				await expect(info).toHaveAttribute('aria-expanded', 'false');
			}
			await page.setViewportSize({ width: 1440, height: 900 });
			for (const [path, name, text] of [
				['/calendar', 'Mehr zu «Kalender»', 'Doppelklicke in eine freie Zeit'],
				['/calendar?view=board&types=tasks', 'Mehr zu «Kalender»', 'Alt + Pfeiltasten'],
				['/finance/payments', 'Mehr zu «Bankdatei importieren»', 'Creditor-Referenz'],
				['/settings', 'Mehr zu «Mahnwesen»', 'Drei Stufen'],
			] as const) {
				await page.goto('/#' + path);
				await expect(page.getByText(text, { exact: false })).toBeHidden();
				await page.getByRole('button', { name }).focus();
				await page.keyboard.press('Enter');
				await expect(page.getByRole('tooltip').filter({ hasText: text })).toBeVisible();
				await page.keyboard.press('Escape');
			}
		},
	);

	test(
		'shows key figures in one compact style, two per row on a phone',
		{ tag: ['@shell', '@finance', '@insights'] },
		async ({ page }) => {
			await signIn(page);
			const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
			for (const [destination, name, desktop, phone] of [
				[null, 'Kennzahlen heute', [4], [2, 2]],
				[/^Finanzen/, 'Kennzahlen Rechnungen', [2], [2]],
				['Auswertungen', 'Kennzahlen', [4], [2, 2]],
			] as const) {
				await page.setViewportSize({ width: 1440, height: 844 });
				if (destination) await navigation.getByRole('link', { name: destination }).click();

				const tiles = page.locator(`main dl[aria-label="${name}"] > div:visible`);
				const rowSizes = () =>
					tiles.evaluateAll((all) => {
						const rows = Map.groupBy(all, (tile) => Math.round(tile.getBoundingClientRect().top));
						return Array.from(rows.values(), (row) => row.length);
					});
				await expect.poll(rowSizes, { message: name + ' (1440px)' }).toEqual(desktop);
				await page.setViewportSize({ width: 390, height: 844 });
				await expect.poll(rowSizes, { message: name + ' (390px)' }).toEqual(phone);
			}
		},
	);

	for (const width of [1440, 390]) {
		test(
			`separates bookkeeping from insights and shows each month's values on demand at ${width}px`,
			{ tag: ['@finance', '@insights'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/finance/reports');
				const main = page.getByRole('main');
				// Bookkeeping only: the receivables by age live in «Auswertungen», reached from here.
				await expect(main.getByText(/nach Alter/)).toHaveCount(0);
				const months = main.getByRole('region', { name: 'Letzte 12 Monate' });
				const month = months.getByRole('button', { name: /: Zahlungseingänge .*, Ausgaben / }).last();
				await month.scrollIntoViewIfNeeded();
				await month.click();
				await expect(page.getByRole('tooltip').filter({ visible: true })).toContainText('Zahlungseingänge');
				await page.keyboard.press('Escape');
				// Month names stay readable on a phone.
				const size = await months
					.locator('li > span')
					.first()
					.evaluate((label) => parseFloat(getComputedStyle(label).fontSize));
				expect(size).toBeGreaterThanOrEqual(12);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
				await main.getByRole('link', { name: 'Auswertungen' }).click();
				await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
				await expect(page.getByRole('link', { name: 'Finanzen › Buchhaltung' })).toBeVisible();
				// A wide table scrolls in its own region on a phone instead of cutting columns off.
				const overdue = page.getByRole('region', { name: 'Überfällig' });
				await expect(overdue).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}
}
