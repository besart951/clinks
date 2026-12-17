import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated Spitex demo workspace.');

test(
	'orders reserve staff and confirms the next person after a decline on desktop and mobile',
	{ tag: '@spitex' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex?date=2026-11-24');
		const card = page
			.getByRole('listitem')
			.filter({ has: page.getByRole('button', { name: 'Springer-Reserve', exact: true }) })
			.first();
		await card.getByRole('button', { name: 'Springer-Reserve' }).click();
		const dialog = page.getByRole('dialog', { name: 'Springer-Reserve', exact: true });
		await dialog.getByRole('button', { name: 'Reserve festlegen' }).click();
		for (const name of ['Daniel Moser', 'Ruth Gerber']) {
			await dialog.getByRole('combobox', { name: 'Person hinzufügen' }).click();
			await page.getByRole('option', { name: new RegExp(name) }).click();
		}
		await page.keyboard.press('Escape');
		await page
			.getByRole('dialog', { name: 'Änderungen verwerfen?' })
			.getByRole('button', { name: 'Abbrechen' })
			.click();
		await expect(dialog.getByRole('listitem').first()).toContainText('Daniel Moser');
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			const down = dialog.getByRole('button', { name: 'Daniel Moser nach unten' });
			await expect(down).toBeVisible();
			await down.focus();
			await page.keyboard.press('Enter');
			await expect(dialog.getByRole('listitem').first()).toContainText('1. Ruth Gerber');
			await expect(dialog.getByRole('button', { name: 'Daniel Moser nach oben' })).toBeFocused();
			await expect
				.poll(
					() =>
						dialog.evaluate((el) => {
							const box = el.getBoundingClientRect();
							return {
								left: Math.max(0, -box.left),
								right: Math.max(0, box.right - innerWidth - 1),
								top: Math.max(0, -box.top),
								bottom: Math.max(0, box.bottom - innerHeight - 1),
								overflow: Math.max(0, el.scrollWidth - el.clientWidth - 1),
							};
						}),
					{ message: 'Reserve dialog inside ' + width + ' × ' + height },
				)
				.toEqual({ left: 0, right: 0, top: 0, bottom: 0, overflow: 0 });
			await page.screenshot({ path: test.info().outputPath('reserve-' + width + '.png') });
			await page.keyboard.press('Enter');
			await expect(dialog.getByRole('listitem').first()).toContainText('1. Daniel Moser');
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(dialog.getByRole('listitem').first()).toContainText('Als Nächstes');
		await page.reload();
		await page.getByRole('button', { name: 'Reserve offen', exact: true }).click();
		await dialog.getByRole('button', { name: 'Absage erfassen' }).click();
		const decline = page.getByRole('dialog', { name: 'Absage erfassen' });
		await expect(decline).toContainText('Daniel Moser');
		await decline.getByRole('button', { name: 'Absage erfassen' }).click();
		await expect(dialog.getByRole('listitem').first()).toContainText('Abgesagt');
		await expect(dialog.getByRole('listitem').nth(1)).toContainText('Als Nächstes');
		await dialog.getByRole('button', { name: 'Übernahme bestätigen' }).click();
		const confirm = page.getByRole('dialog', { name: 'Übernahme bestätigen' });
		await expect(confirm).toContainText('Ruth Gerber');
		await confirm.getByRole('button', { name: 'Übernahme bestätigen' }).click();
		await expect(dialog.getByRole('listitem').nth(1)).toContainText('Übernahme bestätigt');
		await expect(dialog.getByRole('button', { name: 'Absage erfassen' })).toHaveCount(0);
		await dialog.getByRole('button', { name: 'Schliessen' }).last().click();
		await expect(page.getByRole('button', { name: 'Reserve offen', exact: true })).toHaveCount(0);
	},
);
