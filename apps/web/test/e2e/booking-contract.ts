import { expect, type Page } from '@playwright/test';
import type { PublicContract } from '@clinks/contracts/contracts';

export async function signBookingContract(page: Page, url: string) {
	const response = page.waitForResponse(
		(r) => r.request().method() === 'GET' && /\/public\/contracts\/sign\/[^/]+$/.test(new URL(r.url()).pathname),
	);
	await page.goto(url);
	const data = (await (await response).json()) as PublicContract;
	expect(data.state).toBe('ready');
	if (data.state !== 'ready') throw new Error('The verified booking did not expose the expected signer');
	await expect(page.getByRole('heading', { level: 1, name: data.title, exact: true })).toBeVisible();
	await expect(page.locator('.sign-paper')).toContainText('0 Stunden');
	const own = data.fields.filter((f) => f.roleKey === data.roleKey && f.required);
	for (const field of own) {
		const group = page.locator('[data-sign-field="' + field.id + '"]');
		if (field.type === 'signature') {
			await group.getByRole('button', { name: field.label, exact: true }).click();
			const box = page.getByRole('dialog', { name: field.label, exact: true });
			await box.getByRole('button', { name: /^(Tippen|Type)$/ }).click();
			await box.getByRole('textbox').fill(data.signerName);
			await box.getByRole('button', { name: /Unterschrift übernehmen|Use signature/ }).click();
		} else if (field.type === 'checkbox') await group.getByRole('checkbox').check();
		else
			await group
				.locator('input')
				.fill(
					field.type === 'date'
						? new Date().toISOString().slice(0, 10)
						: field.type === 'initials'
							? 'SB'
							: field.type === 'place'
								? 'Winterthur'
								: 'Test',
				);
	}
	if (!own.some((f) => f.type === 'place'))
		await page.getByLabel(/Ort der Unterschrift|Place of signing/).fill('Winterthur');
	await page.getByLabel(/Ich habe den Vertrag gelesen|I have read the contract/).check();
	await page.getByRole('button', { name: /Verbindlich unterschreiben|Sign contract/ }).click();
	await expect(page.getByRole('heading', { name: /Vertrag abgeschlossen|Contract completed/ })).toBeVisible();
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: /Unterschriebenes PDF herunterladen|Download signed PDF/ }).click();
	expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
}
