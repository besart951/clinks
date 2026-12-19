import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses isolated notes in the demo.');
for (const width of [1440, 390]) {
	test(
		'inserts prompts at the caret, discards or saves only confirmed text at ' + width,
		{ tag: '@spitex' },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
			await page.goto('/#/spitex/clients');
			await page.locator('a[href^="#/spitex/clients/"]').first().click();
			await page.setViewportSize({ width, height: 844 });
			const entries = page.locator('[data-section="client.notes"]');
			const start = entries.getByRole('button', { name: 'Neuer Eintrag' });
			const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!).notes);
			await expect(start).toBeVisible();
			const original = await data();
			await start.click();
			const assessment = entries.getByRole('textbox', { name: 'Beurteilung' });
			const prompt = entries.getByRole('button', { name: 'Textbaustein für Beurteilung' });
			await assessment.fill('AnfangEnde');
			await assessment.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(6, 6));
			await prompt.press('Enter');
			await expect(page.getByRole('menuitem', { name: 'Beobachtung' })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(prompt).toBeFocused();
			await expect(assessment).toHaveValue('AnfangEnde');
			await prompt.press('Enter');
			await page.getByRole('menuitem', { name: 'Beobachtung' }).press('Enter');
			await expect(assessment).toBeFocused();
			await expect(assessment).toHaveValue('Anfang\nBeobachtung – \nEnde');
			await page.keyboard.insertText('Entwurf');
			await prompt.click();
			await page.getByRole('menuitem', { name: 'Verlauf' }).click();
			await expect(assessment).toBeFocused();
			await page.keyboard.insertText('offen');
			await expect(assessment).toHaveValue('Anfang\nBeobachtung – Entwurf\nVerlauf – offen\nEnde');
			await expect(entries.getByRole('textbox', { name: 'Befinden' })).toHaveValue('');
			await entries.getByRole('button', { name: 'Abbrechen' }).click();
			await page.getByRole('button', { name: 'Verwerfen', exact: true }).click();
			await expect(start).toBeVisible();
			expect(await data()).toEqual(original);
			await start.click();
			await expect(assessment).toHaveValue('');
			await assessment.fill('Vorher');
			await assessment.evaluate((field: HTMLTextAreaElement) => field.select());
			await prompt.click();
			await page.getByRole('menuitem', { name: 'Massnahme' }).click();
			await expect(assessment).toBeFocused();
			await page.keyboard.insertText('Test');
			await expect(assessment).toHaveValue('Vorher\nMassnahme – Test');
			await assessment.fill('Vorher\nMassnahme – korrigiert');
			expect(await data()).toEqual(original);
			await entries.getByRole('button', { name: 'Speichern', exact: true }).click();
			await expect(start).toBeVisible();
			await page.reload();
			await expect(entries.getByRole('button', { name: /Massnahme – korrigiert/ })).toHaveCount(1);
			const saved = await data();
			expect(saved).toHaveLength(original.length + 1);
			expect(saved).toEqual(expect.arrayContaining(original));
			expect(saved).toContainEqual(
				expect.objectContaining({
					assessment: 'Vorher\nMassnahme – korrigiert',
					plan: '',
					subjective: '',
					objective: '',
				}),
			);
			await expect(entries.getByRole('button', { name: /Textbaustein/ })).toHaveCount(0);
		},
	);
}
