import { expect, test, type Page } from '@playwright/test';
import { signIn, switchAccount } from './helpers';

test.skip(
	!!process.env.VITE_API_URL,
	'Uses the populated Spitex demo workspace; the API path is in the integration test.',
);

const shots = process.env.CARE_SHOTS;

async function shot(page: Page, name: string) {
	if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

async function spitex(page: Page) {
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
}

async function openClientRecord(page: Page) {
	await signIn(page);
	await spitex(page);
	await page.goto('/#/spitex/clients');
	await page
		.getByRole('link', { name: /Anna Gerber/ })
		.first()
		.click();
	await page.getByRole('radio', { name: 'Pflege' }).click();
}

test('lines up dressing measurements and shows the saved change interval', { tag: '@spitex' }, async ({ page }) => {
	await openClientRecord(page);
	await page.getByRole('button', { name: 'Wunde erfassen' }).click();
	const form = page.getByRole('dialog');
	await form.getByLabel('Lage', { exact: true }).fill('Unterschenkel links');
	await form.getByLabel('Art', { exact: true }).fill('Schürfung');
	await form.getByRole('button', { name: 'Speichern' }).click();
	const open = page.getByRole('button', { name: 'Verbandwechsel erfassen' });
	await open.click();
	const length = form.getByLabel('Länge (mm)', { exact: true });
	const widthMm = form.getByLabel('Breite (mm)', { exact: true });
	const interval = form.getByLabel('Wechsel alle (Tage)', { exact: true });
	await length.fill('14');
	await widthMm.fill('8');
	await interval.fill('1');
	for (const width of [1440, 390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await expect
			.poll(
				async () => {
					const tops = await Promise.all(
						[length, widthMm, interval].map((field) => field.evaluate((el) => el.getBoundingClientRect().top)),
					);
					return Math.max(...tops) - Math.min(...tops);
				},
				{ message: 'Measurement inputs should share a row at ' + width + ' px' },
			)
			.toBeLessThanOrEqual(1);
	}
	const save = form.getByRole('button', { name: 'Eintrag speichern' });
	await save.click();
	const wounds = page.getByRole('region', { name: 'Wunddokumentation' });
	await expect(wounds).toContainText('14 × 8 mm');
	await expect(wounds).toContainText('Täglich');
	await open.click();
	await expect(interval).toHaveValue('1');
	await interval.fill('3');
	await save.click();
	await expect(wounds).toContainText('alle 3 Tage');
});

test('planners keep the medication plan in the client file', { tag: '@spitex' }, async ({ page }) => {
	await openClientRecord(page);
	await expect(page.getByRole('heading', { name: 'Medikation' })).toBeVisible();
	const toggle = page.getByRole('button', { name: /^Medikation/ });
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await shot(page, `record-${page.viewportSize()!.width}`);

	await page.getByRole('button', { name: 'Medikament hinzufügen' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel('Medikament', { exact: true }).fill('Amlodipin 5 mg');
	await sheet.getByLabel('Morgen').fill('1');
	await sheet.getByRole('button', { name: 'Speichern' }).click();
	await expect(sheet).toBeHidden();
	const plan = page.getByRole('region', { name: 'Medikation' });
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(plan.getByRole('rowheader', { name: /Amlodipin 5 mg/ })).toBeVisible();
	for (const width of [320, 1024, 390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await expect(page.getByRole('heading', { name: 'Pflegeplanung' })).toBeVisible();
		// The heading exists in both layouts. Check the document once the sidebar and medication rows have reflowed.
		await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		await expect(plan.getByRole('rowheader', { name: /Amlodipin 5 mg/ })).toBeVisible();
	}

	// Stopped, it moves under «Abgesetzt» and appears in the history.
	const edit = plan.getByRole('button', { name: 'Amlodipin 5 mg bearbeiten' });
	await edit.scrollIntoViewIfNeeded();
	await expect(edit).toBeInViewport({ ratio: 1 });
	await edit.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Absetzen' }).click();
	await expect(plan.getByRole('rowheader', { name: /Amlodipin 5 mg/ })).toBeHidden();
	await expect(page.getByText('Medikament abgesetzt').first()).toBeVisible();
});

test(
	'staff record vital signs on a visit, warned over the limit, and the file shows them',
	{ tag: '@spitex' },
	async ({ page }) => {
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/visits?week=2026-11-16');
		await page.getByRole('button', { name: 'Vitalwerte erfassen' }).first().click();
		const sheet = page.getByRole('dialog');
		const client = ((await sheet.getByRole('heading').first().textContent()) ?? '').split(' · ')[0].trim();
		await sheet.getByLabel('Systolisch (mmHg)').fill('178');
		await sheet.getByLabel('Diastolisch (mmHg)').fill('92');
		const oxygen = sheet.getByLabel('Sauerstoffsättigung (%)', { exact: true });
		await oxygen.fill('101');
		await expect(oxygen).toHaveAttribute('aria-invalid', 'true');
		await oxygen.fill('98');
		await expect(sheet.getByText(/Systolisch 178 mmHg liegt über dem Grenzwert/)).toBeVisible();
		await shot(page, 'visit-vitals-390');
		await sheet.getByRole('button', { name: 'Vitalwerte speichern' }).click();
		await expect(sheet.getByText('Gespeichert.')).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await page.setViewportSize({ width: 1400, height: 900 });
		// Back from the phone the navigation stays a rail: open it for the account menu. Wait for the desktop
		// layout first, or the check runs before the rail is there.
		const expand = page.getByRole('button', { name: 'Navigation ausklappen' });
		await expect(expand.or(page.getByRole('button', { name: 'Kontomenü' }))).toBeVisible();
		if (await expand.isVisible()) await expand.click();
		await switchAccount(page, 'besi@stille.ch');
		await spitex(page);
		await page.goto('/#/spitex/clients');
		await page.getByRole('link', { name: client }).first().click();
		await page.getByRole('radio', { name: 'Pflege' }).click();
		await expect(page.getByText('Vitalwerte · Daniel Moser').first()).toBeVisible();
		await expect(page.getByText(/178\/92 mmHg/).first()).toBeVisible();
		await expect(page.getByText('Sauerstoffsättigung', { exact: true }).locator('..')).toContainText('98');
	},
);
