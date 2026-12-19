import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated team of the demo workspace.');

test(
	'keeps role, workload and team actions reachable when navigation takes part of the width',
	{ tag: ['@settings', '@time', '@auth'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/team');
		const row = page.getByRole('row').filter({ hasText: 'Sandra Roth' });
		const actions = row.getByRole('button', { name: 'Weitere Aktionen' });
		const target = row.getByRole('button', { name: /^Pensum von Sandra Roth ändern/ });
		const title = row.getByRole('button', { name: /^Funktion von Sandra Roth ändern/ });
		const role = row.getByRole('combobox', { name: 'Rolle' });
		const listing = page.getByRole('table').filter({ has: page.getByRole('link', { name: 'Sandra Roth' }) });
		await expect(actions).toBeVisible();
		for (const width of [1024, 768, 820, 900, 1180, 1280, 1400, 1440, 720, 390, 320]) {
			await page.setViewportSize({ width, height: 900 });
			await expect
				.poll(() => listing.evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth))
				.toBeLessThanOrEqual(1);
			await expect(role).toBeVisible();
			await expect(title).toBeVisible();
			await expect(target).toBeVisible();
			await actions.scrollIntoViewIfNeeded();
			await expect(actions).toBeInViewport({ ratio: 1 });
			if (width >= 1280) await expect(listing.getByRole('columnheader', { name: 'Letzte Anmeldung' })).toBeVisible();
			if (![1024, 768, 320].includes(width)) continue;
			await role.click();
			await expect(page.getByRole('option').first()).toBeVisible();
			await page.keyboard.press('Escape');
			await actions.press('Enter');
			await expect(page.getByRole('menu').getByText('Letzte Anmeldung')).toBeInViewport();
			await expect(page.getByRole('menuitem', { name: 'Von allen Geräten abmelden' })).toBeInViewport();
			await page.keyboard.press('Escape');
			await expect(actions).toBeFocused();
			await title.click();
			const input = row.getByRole('textbox', { name: 'Funktion von Sandra Roth' });
			await expect(input).toHaveValue('Physiotherapeutin');
			await input.fill('Entwurf');
			await input.press('Escape');
			await expect(title).toHaveText('Physiotherapeutin');
			await target.click();
			await expect(page.getByRole('dialog', { name: 'Pensum von Sandra Roth' })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(target).toBeFocused();
		}
	},
);
