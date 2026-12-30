import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function navigationTests() {
	for (const width of [1440, 390]) {
		test(
			`keeps the sidebar quiet: the trial, theme, language and person at its foot at ${width}px`,
			{
				tag: ['@shell'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await signIn(page);
				// The trial is a note in the sidebar, no longer a band across every page.
				await expect(page.getByText(/Deine Testphase endet/)).toHaveCount(0);
				// On a phone the sidebar is the drawer behind «Mehr».
				if (width < 768) await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
				const sidebar =
					width < 768 ? page.getByRole('dialog', { name: 'Hauptnavigation' }) : page.getByRole('complementary');
				await expect(sidebar.getByText('Testphase: 9 Tage')).toBeVisible();
				await expect(sidebar.getByRole('link', { name: 'Abo wählen' })).toHaveAttribute('href', /settings\/billing/);
				// The workspace names what it is and where; the current page is marked for assistive technology too.
				await expect(sidebar.getByRole('button', { name: 'Arbeitsbereich' })).toContainText('Praxis');
				await expect(sidebar.getByRole('link', { name: 'Start' })).toHaveAttribute('aria-current', 'page');
				await expect(sidebar.getByRole('button', { name: 'Dunkel' })).toBeVisible();
				await expect(sidebar.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' })).toContainText('DE-CH');
				await expect(sidebar.getByRole('button', { name: 'Kontomenü' })).toContainText('Administrator');
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}
}
