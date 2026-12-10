import { expect, type Browser, type Page } from '@playwright/test';

type ReadCode = (email: string) => string;
export async function enterCode(page: Page, email: string, readCode: ReadCode) {
	await page.getByLabel('E-Mail-Adresse').fill(email);
	const challenge = page.waitForResponse(
		(r) => new URL(r.url()).pathname.endsWith('/viewer/code') && r.request().method() === 'POST',
	);
	await page.getByRole('button', { name: 'Code anfordern' }).click();
	expect((await challenge).status()).toBe(202);
	await page.getByLabel('Bestätigungscode').fill(readCode(email));
	await page.getByRole('button', { name: 'Code bestätigen' }).click();
	await expect(page.getByText('Sie sind angemeldet.')).toBeVisible();
}

/** The original independent browser stays signed in while two people take turns on this device. */
export async function checkSharedDevice(browser: Browser, portal: string, email: string, readCode: ReadCode) {
	const shared = await browser.newContext({ viewport: { width: 390, height: 844 } });
	try {
		const page = await shared.newPage(),
			secondTab = await shared.newPage();
		await page.goto(portal);
		await enterCode(page, email, readCode);
		await expect(page.getByText('Nur für diese Testperson')).toBeVisible();
		await secondTab.goto(portal);
		await expect(secondTab.getByText('Nur für diese Testperson')).toBeVisible();
		await page.getByRole('button', { name: 'Abmelden' }).click();
		await enterCode(page, 'second-guest@example.test', readCode);
		await expect(page.getByText('Aktuell sind keine Inhalte für Sie freigegeben.')).toBeVisible();
		await secondTab.reload();
		await expect(secondTab.getByText('Aktuell sind keine Inhalte für Sie freigegeben.')).toBeVisible();
		await expect(secondTab.getByText('Nur für diese Testperson')).toHaveCount(0);
	} finally {
		await shared.close();
	}
}
