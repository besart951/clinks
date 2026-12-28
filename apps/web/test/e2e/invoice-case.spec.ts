import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses two people in the populated local demo.');

async function choose(page: Page, name: string) {
	await page.locator('#inv-contact').click();
	await page.getByPlaceholder('Kontakt suchen …', { exact: true }).fill(name);
	await page.getByRole('option', { name: new RegExp(name) }).click();
}

for (const width of [320, 390, 1440]) {
	test(
		'keeps the clinical case with its invoice recipient at ' + width,
		{ tag: ['@finance', '@physio'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/finance/invoices/new');
			const recipient = page.locator('#inv-contact');
			const tariff = page.getByRole('button', { name: /^7301/ }).first();
			const diagnosis = page.locator('#physio-diagnosis');
			const notes = page.locator('#inv-notes');
			const price = page.getByLabel('Preis CHF').first();
			await tariff.click();
			await choose(page, 'Ursula Baumann');
			await expect(diagnosis).toBeVisible();
			await expect(price).toHaveValue('54.25');
			const prescription = page.locator('#physio-prescription-choice');
			await expect(prescription).toContainText('Sitzungen');
			expect(
				await prescription.evaluate((control) => {
					const box = control.getBoundingClientRect();
					const card = control.closest('section')!.getBoundingClientRect();
					const value = control.querySelector('span')!;
					return {
						inside: box.left >= card.left && box.right <= card.right,
						truncated: value.scrollWidth > value.clientWidth + 1 || value.scrollHeight > value.clientHeight + 1,
						overflow: document.documentElement.scrollWidth - window.innerWidth,
					};
				}),
			).toEqual({ inside: true, truncated: false, overflow: 0 });
			await diagnosis.fill('Fall A');
			await notes.fill('Notiz A');
			await choose(page, 'Marco Bianchi');
			const change = page.getByRole('dialog', { name: 'Empfänger wechseln?' });
			await expect(change).toContainText('Marco Bianchi');
			const cancel = change.getByRole('button', { name: 'Abbrechen' });
			await expect(cancel).toBeFocused();
			await cancel.click();
			await expect(recipient).toHaveText('Ursula Baumann');
			await expect(diagnosis).toHaveValue('Fall A');
			await expect(notes).toHaveValue('Notiz A');
			await choose(page, 'Marco Bianchi');
			await change.getByRole('button', { name: 'Neu beginnen' }).click();
			await expect(recipient).toHaveText('Marco Bianchi');
			await expect(diagnosis).toHaveCount(0);
			await expect(notes).toHaveValue('');
			await expect(price).toHaveValue('0.00');
			await tariff.click();
			await expect(diagnosis).toBeVisible();
			await expect(diagnosis).not.toHaveValue('Fall A');
			await diagnosis.fill('Fall B');
			await page.getByRole('button', { name: width < 768 ? 'Entwurf' : 'Als Entwurf speichern', exact: true }).click();
			await page.getByRole('link', { name: 'Bearbeiten', exact: true }).click();
			await expect(diagnosis).toHaveValue('Fall B');
			const saved = page.url();
			await choose(page, 'Ursula Baumann');
			await expect(page).toHaveURL(/invoices\/new\?contact=/);
			await expect(recipient).toHaveText('Ursula Baumann');
			await expect(diagnosis).toHaveCount(0);
			await page.goto(saved);
			await expect(recipient).toHaveText('Marco Bianchi');
			await expect(diagnosis).toHaveValue('Fall B');
		},
	);
}
