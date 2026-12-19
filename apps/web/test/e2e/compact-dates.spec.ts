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

test(
	'keeps the English tour date inside the picker and the two visit controls on the same line',
	{ tag: ['@spitex', '@calendar', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).first().click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex?date=2026-11-27');
		await page.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		const create = page.getByRole('button', { name: 'New visit', exact: true });
		await expect(create).toBeVisible();
		await page.setViewportSize({ width: 768, height: 900 });
		const more = page.getByRole('button', { name: 'More actions', exact: true });
		await expect(more).toBeVisible();
		expect((await more.boundingBox())!.y).toBeCloseTo((await create.boundingBox())!.y, 0);
		await page.setViewportSize({ width: 320, height: 844 });
		const picker = page.getByRole('button', { name: /Friday, November 27, 2026.*Choose a date/ });
		await expect(picker.getByText('Fri, Nov 27', { exact: true })).toBeVisible();
		expect(await picker.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
		await picker.click();
		await expect(page.getByRole('dialog')).toBeVisible();
	},
);
