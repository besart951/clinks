import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');

test(
	'shows the period’s revenue, receivables, utilization and overdue invoices',
	{ tag: '@insights' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('link', { name: 'Auswertungen' }).first().click();
		await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
		await expect(page.getByText('Umsatz verrechnet')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Offene Rechnungen nach Alter' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Auslastung pro Person' })).toBeVisible();

		// Another period moves the label; the year view still shows six bars.
		const label = page.locator('[aria-live="polite"]').first();
		const before = await label.textContent();
		await page.getByRole('button', { name: 'Vorheriger Zeitraum' }).click();
		await expect(label).not.toHaveText(before!);
		await page.getByRole('radio', { name: 'Jahr' }).click();
		await expect(page.getByRole('list', { name: 'Umsatz' }).getByRole('listitem')).toHaveCount(6);

		// An overdue invoice opens from the list.
		const overdue = page.getByRole('region', { name: 'Überfällig' });
		const first = overdue.getByRole('link').first();
		const number = (await first.textContent())!.trim();
		await first.click();
		await expect(page).toHaveURL(/#\/finance\/invoices\//);
		await expect(page.getByText(number).first()).toBeVisible();

		await page.setViewportSize({ width: 390, height: 844 });
		await page.goBack();
		await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	},
);

test('reads and exports the selected year on a narrow phone', { tag: ['@finance', '@insights'] }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 844 });
	await page.goto('/#/finance/reports');
	await page.getByText('Werte als Tabelle').click();
	const table = page.getByRole('table', { name: 'Letzte 12 Monate' });
	await expect(table.getByRole('row')).toHaveCount(13);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	await page.getByRole('main').getByRole('link', { name: 'Auswertungen' }).click();
	const owed = page.locator('dl[aria-label="Kennzahlen"] > div').filter({ hasText: 'Offene Debitoren' });
	const value = owed.locator('dd').first();
	await expect(value).toContainText('CHF');
	await page.evaluate(() => document.fonts.ready);
	expect(await value.evaluate((el) => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
	expect(
		await owed
			.locator('dd')
			.last()
			.evaluate((el) => el.scrollWidth <= el.clientWidth),
	).toBe(true);
	await page.getByRole('radio', { name: 'Jahr' }).click();
	await page.getByRole('button', { name: 'Vorheriger Zeitraum' }).click();
	const year = await page.getByRole('main').locator('p[aria-live="polite"]').innerText();
	expect(year).toMatch(/^\d{4}$/);
	const pending = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Export', exact: true }).click();
	const file = await pending;
	expect(file.suggestedFilename()).toBe('Auswertungen-' + year + '-01-01.xlsx');
	const xlsx = await readFile(await file.path());
	expect(xlsx.subarray(0, 2).toString()).toBe('PK');
	expect(xlsx.includes('xl/worksheets/sheet4.xml')).toBe(true);
});
test(
	'keeps hours, amounts and reminder levels visible in narrow insights',
	{ tag: ['@insights', '@finance'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/#/insights');
		const team = page.getByRole('region', { name: 'Auslastung pro Person' });
		const overdue = page.getByRole('region', { name: 'Überfällig' });
		const invoice = overdue.getByRole('link').first();
		await expect(invoice).toBeVisible();
		const number = (await invoice.innerText()).trim();
		const cells = async () =>
			[
				...(await team.locator('tbody tr').first().locator('th,td').allInnerTexts()),
				...(await overdue.locator('tbody tr').first().locator('th,td').allInnerTexts()),
			].map((item) => item.replace(/\s+/g, ' ').trim());
		const wide = await cells();
		expect(wide.join(' ')).toContain('CHF');
		for (const width of [768, 900, 720, 390, 320]) {
			await page.setViewportSize({ width, height: 900 });
			for (const region of [team, overdue]) {
				await expect.poll(() => region.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
				await expect(region.locator('tbody tr').first().locator('td').last()).toBeVisible();
				await expect(region).toHaveCSS('mask-image', 'none');
			}
			expect(await cells()).toEqual(wide);
		}
		await invoice.press('Enter');
		await expect(page).toHaveURL(/#\/finance\/invoices\//);
		await expect(page.getByText(number).first()).toBeVisible();
	},
);

test.describe('opening a figure on the phone', () => {
	test.use({ hasTouch: true });

	for (const [width, height, font] of [
		[640, 320, 16],
		[320, 640, 20],
	] as const) {
		test(
			`reveals the selected value and its heading between the bars at ${width}px`,
			{ tag: ['@insights', '@layout'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height });
				await signIn(page);
				await page.goto('/#/insights');
				const card = page.getByRole('link', { name: /Umsatz verrechnet/ });
				await expect(card).toBeVisible();
				await page
					.locator('html')
					.evaluate((el, size) => el.style.setProperty('font-size', size + 'px', 'important'), font);

				const detail = page.getByRole('region', { name: 'Umsatz verrechnet', exact: true });
				const heading = detail.getByRole('heading', { name: 'Umsatz verrechnet', exact: true });
				const back = detail.getByRole('link', { name: 'Zur Übersicht' });
				for (const input of ['touch', 'keyboard']) {
					if (input === 'touch') await card.tap();
					else await card.press('Enter');
					await expect(heading).toBeFocused();
					// Intersection with the viewport alone misses the fixed navigation covering the text.
					for (const item of [heading, back, detail.getByText(/CHF/).first()]) {
						await expect
							.poll(() =>
								item.evaluate((el) => {
									const { x, width, top, bottom } = el.getBoundingClientRect();
									return [top + 1, bottom - 1].every((y) => el.contains(document.elementFromPoint(x + width / 2, y)));
								}),
							)
							.toBe(true);
					}
					await back.tap();
					await expect(card).toBeVisible();
				}
			},
		);
	}
});
