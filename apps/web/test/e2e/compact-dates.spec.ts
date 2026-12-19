import { expect, test, type Locator } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated practice in the browser demo.');

async function expectTogether(label: Locator, suffix: RegExp) {
	await expect(label).toBeVisible();
	await expect
		.poll(() =>
			label.evaluate((node, pattern) => {
				const marker = pattern.exec(node.textContent);
				if (!marker || !node.firstChild) return false;
				const range = document.createRange();
				range.selectNodeContents(node);
				range.setStart(node.firstChild, marker.index);
				return range.getClientRects().length === 1 && node.scrollWidth <= node.clientWidth + 1;
			}, suffix),
		)
		.toBe(true);
}

test(
	'keeps a twelve-hour appointment time together in the patient summary',
	{ tag: ['@physio', '@calendar', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('link', { name: 'Luca Baumann', exact: true }).click();
		await expect(page.getByRole('region', { name: 'Auf einen Blick' })).toBeVisible();
		await page.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		const time = /\d+:\d{2}\s[AP]M$/;
		const stamp = page.getByRole('link', { name: /Next appointment/ }).getByText(time);
		for (const width of [320, 340, 390]) {
			await page.setViewportSize({ width, height: 844 });
			await expectTogether(stamp, time);
		}
	},
);

test(
	'keeps the week number next to its label in a staff calendar',
	{ tag: ['@spitex', '@calendar', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).first().click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex?date=2026-11-23');
		await page.getByRole('grid').first().locator('..').getByRole('link', { name: 'Fatma Yilmaz' }).first().click();
		const week = /KW\s+48$/;
		const label = page.getByRole('button', { name: /KW\s+48/ }).getByText(week);
		for (const width of [320, 340, 360, 390]) {
			await page.setViewportSize({ width, height: 844 });
			await expectTogether(label, week);
		}
	},
);
