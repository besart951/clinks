import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test.skip(!!process.env.VITE_API_URL, 'Uses the demo workspace.');
for (const width of [1440, 390]) {
	test(`creates and reuses a referrer at ${width}px`, { tag: ['@physio', '@contacts'] }, async ({ page }, info) => {
		await page.setViewportSize({ width, height: 900 });
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('button', { name: 'Neue:r Patient:in' }).click();
		let sheet = page.getByRole('dialog', { name: 'Neue:r Patient:in' });
		await sheet.getByLabel('Vorname', { exact: true }).fill('Mia');
		await sheet.getByLabel('Nachname', { exact: true }).fill('Patiententest');
		await sheet.getByRole('button', { name: 'Zuweiser neu erfassen' }).click();
		await sheet.getByLabel('Vorname', { exact: true }).last().fill('Alex');
		await sheet.getByLabel('Nachname', { exact: true }).last().fill('Zuweisertest');
		await sheet.getByLabel('ZSR-Nummer').fill('N 7372.01');
		await page.screenshot({ path: info.outputPath('referrer-form.png') });
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { name: 'Mia Patiententest' })).toBeVisible();
		await expect(page.getByRole('main').getByRole('link', { name: 'Alex Zuweisertest' })).toBeVisible();
		await page.goto('/#/physio');
		await page.getByRole('button', { name: 'Neue:r Patient:in' }).click();
		sheet = page.getByRole('dialog', { name: 'Neue:r Patient:in' });
		await sheet.getByLabel('Vorname', { exact: true }).fill('Leo');
		await sheet.getByLabel('Nachname', { exact: true }).fill('Patiententest');
		await sheet.getByLabel('Name, Ort, GLN oder ZSR suchen').fill('N 7372.01');
		await sheet.getByRole('button', { name: /Alex Zuweisertest/ }).click();
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { name: 'Leo Patiententest' })).toBeVisible();
		await expect(page.getByRole('main').getByRole('link', { name: 'Alex Zuweisertest' })).toBeVisible();
	});
}
