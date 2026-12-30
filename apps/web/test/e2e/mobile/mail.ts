import { expect, test, type Locator } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function mailTests() {
	test('swipes a mail to archive it and picks several with a long press', { tag: '@mail' }, async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await context.newPage();
		await signIn(page);
		await page.goto('/#/mail');
		const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
		await expect(rows.first()).toBeVisible();
		const count = await rows.count();
		const touch = async (row: Locator, type: string, x: number, y: number) =>
			row.dispatchEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y });
		// Swiping left far enough archives the mail.
		const box = (await rows.first().boundingBox())!;
		const y = box.y + box.height / 2;
		await touch(rows.first(), 'pointerdown', box.x + box.width - 20, y);
		for (const step of [30, 80, 160, 240]) await touch(rows.first(), 'pointermove', box.x + box.width - 20 - step, y);
		await touch(rows.first(), 'pointerup', box.x + 20, y);
		await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
		await expect(rows).toHaveCount(count - 1);
		// A long press starts picking; a tap then adds another mail instead of opening it.
		const first = (await rows.first().boundingBox())!;
		await touch(rows.first(), 'pointerdown', first.x + 40, first.y + 10);
		await page.waitForTimeout(650);
		await touch(rows.first(), 'pointerup', first.x + 40, first.y + 10);
		const bar = page.getByRole('region', { name: 'Auswahl' });
		await expect(bar).toContainText('1 ausgewählt');
		await rows.nth(1).getByRole('button').first().tap();
		await expect(bar).toContainText('2 ausgewählt');
		await context.close();
	});

	test(
		'reads a mail on a phone with the actions at the bottom and refreshes the list by pulling',
		{ tag: '@mail' },
		async ({ browser }) => {
			const context = await browser.newContext({
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			});
			const page = await context.newPage();
			await signIn(page);
			await page.goto('/#/mail');
			const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
			await expect(rows.first()).toBeVisible();
			const count = await rows.count();
			// Pulling the list down from the top refreshes it.
			const area = page.getByRole('list', { name: 'Posteingang' }).locator('..');
			const box = (await area.boundingBox())!;
			const at = (y: number) => [{ identifier: 1, clientX: box.x + 40, clientY: y }];
			await area.dispatchEvent('touchstart', { touches: at(box.y + 10) });
			await area.dispatchEvent('touchmove', { touches: at(box.y + 90) });
			await area.dispatchEvent('touchmove', { touches: at(box.y + 200) });
			await expect(page.getByRole('status').filter({ hasText: 'Zum Aktualisieren ziehen' })).toBeVisible();
			await area.dispatchEvent('touchend', { touches: [] });
			await expect(page.getByRole('status').filter({ hasText: /Aktualisieren|aktualisiert/ })).toHaveCount(0);

			await expect(rows).toHaveCount(count);
			await rows.first().getByRole('button').first().tap();
			const bar = page.getByRole('toolbar', { name: 'Aktionen für die Mail' });
			await expect(bar).toBeInViewport();
			await bar.getByRole('button', { name: 'Archivieren' }).tap();
			await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
			await expect(rows).toHaveCount(count - 1);
			await context.close();
		},
	);

	test(
		'lets a phone announce new mail per mailbox once notifications are allowed',
		{ tag: '@mail' },
		async ({ browser }) => {
			const context = await browser.newContext({
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			});
			await context.grantPermissions(['notifications']);
			const page = await context.newPage();
			await signIn(page);
			await page.goto('/#/settings/profile');
			await page.getByRole('switch', { name: 'Push-Mitteilungen auf dem Handy' }).tap();
			await expect(page.getByRole('group', { name: 'Mitteilungen für neue Mails' })).toBeVisible();
			await expect(page.getByRole('switch', { name: 'Alle übrigen Adressen' })).toBeChecked();
			await context.close();
		},
	);
}
