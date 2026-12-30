import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function mailTests() {
	test(
		'selects mail recipients by keyboard and keeps long addresses inside the compose field',
		{ tag: '@mail' },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width: 320, height: 710 });
			await page.goto('/#/mail');
			await page.getByRole('button', { name: 'Neue Mail' }).click();
			const sheet = page.getByRole('dialog', { name: 'Neue Mail' });
			const to = sheet.getByLabel('An', { exact: true });
			await to.fill('example');
			const option = sheet.locator('ul button').first();
			await to.press('Tab');
			await expect(option).toBeFocused();
			const email = (await option.innerText()).split('\n').at(-1)!;
			await option.press('Enter');
			await expect(sheet.getByRole('button', { name: email + ' entfernen' })).toBeVisible();
			await expect(to).toBeFocused();
			const long = 'therapiekoordination.ostschweiz@praxisgemeinschaft-beispiel.example.ch';
			await to.fill(long);
			await to.press('Enter');
			const remove = sheet.getByRole('button', { name: long + ' entfernen' });
			const field = await to.locator('..').boundingBox();
			const action = await remove.boundingBox();
			expect(action!.x + action!.width).toBeLessThanOrEqual(field!.x + field!.width);
			await remove.click();
			await expect(remove).toHaveCount(0);
		},
	);

	test(
		'keeps deleting out of the way: behind ⋯ in lists, in a danger zone for the account',
		{ tag: ['@mail', '@settings'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/mail/campaigns');
			await expect(page.locator('main').getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
			const actions = page.getByRole('button', { name: /^Aktionen für / }).first();
			await actions.click();
			await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeVisible();
			await page.keyboard.press('Escape');
			await page.goto('/#/mail/templates');
			// Wait for the list: a hash change while the previous page still loads can be undone by it.
			await expect(page.getByRole('button', { name: /^Aktionen für / }).first()).toBeVisible();
			await expect(page.getByRole('button', { name: 'Neue Vorlage' })).toBeVisible();
			await expect(page.locator('main').getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
			await page.goto('/#/settings/billing');
			await expect(page.getByRole('heading', { name: 'Abo & Rechnungen', level: 1 })).toBeVisible();
			await expect(page.getByRole('region', { name: 'Abo kündigen' })).toBeVisible();
		},
	);

	for (const width of [1440, 390]) {
		test(
			`names whom a campaign goes to and when, with its actions behind ⋯ at ${width}px`,
			{ tag: ['@mail'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/mail/campaigns');
				const main = page.getByRole('main');
				await expect(main.getByText(/^Zielgruppe: |^.+ · \d{2}\.\d{2}\.\d{4}/).first()).toBeVisible();
				await expect(main.getByRole('button', { name: 'Duplizieren' })).toHaveCount(0);
				await main
					.getByRole('button', { name: /^Aktionen für / })
					.first()
					.click();
				await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeVisible();
				await page.keyboard.press('Escape');
				await page.goto('/#/mail/templates');
				await expect(main.getByRole('link', { name: 'Einstellungen › E-Mail' })).toBeVisible();
			},
		);
	}
}
