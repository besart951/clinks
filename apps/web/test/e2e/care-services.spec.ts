import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers';

test.skip(
	!!process.env.VITE_API_URL,
	'Uses the populated Spitex demo workspace; the API path is in the integration test.',
);

const shots = process.env.CARE_SHOTS;

async function shot(page: Page, name: string) {
	if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test('staff record services on their visit, ticked from the order', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page, 'daniel.moser@spitex-seeland.ch');
	await page.goto('/#/visits?week=2026-11-16');
	await page.getByRole('button', { name: 'Leistungen erfassen' }).first().click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { name: 'Laut Verordnung' })).toBeVisible();
	await expect(sheet.getByText('Abgerechnet')).toBeVisible();
	await shot(page, `visit-sheet-${page.viewportSize()!.width}`);

	// An item of the order: ticked with ten minutes, unticked again.
	const item = sheet.getByRole('checkbox').first();
	const wasChecked = (await item.getAttribute('aria-checked')) === 'true';
	await item.click();
	await expect(item).toHaveAttribute('aria-checked', String(!wasChecked));
	await item.click();
	await expect(item).toHaveAttribute('aria-checked', String(wasChecked));

	// Something beyond the order: ten minutes, then five more.
	await sheet.getByLabel('Tätigkeit').fill('Sturzabklärung');
	await sheet.getByRole('button', { name: 'Leistung hinzufügen' }).click();
	const extra = sheet.getByRole('group', { name: 'Minuten für Sturzabklärung' });
	await expect(extra.locator('output')).toHaveText('10 min');
	await extra.getByRole('button', { name: '5 Minuten mehr' }).click();
	await expect(extra.locator('output')).toHaveText('15 min');
	await extra.getByRole('button', { name: '5 Minuten weniger' }).click();
	await extra.getByRole('button', { name: '5 Minuten weniger' }).click();
	await extra.getByRole('button', { name: '5 Minuten weniger' }).click();
	await expect(sheet.getByText('Sturzabklärung')).toBeHidden();
});

test('planners see the month per client and close it with a reason', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	const table = page.getByRole('region', { name: 'Leistungen pro Klientin' });
	await expect(table).toBeVisible();
	await expect(page.getByText('Zulasten Krankenkasse')).toBeVisible();
	await shot(page, `month-${page.viewportSize()!.width}`);

	const row = table.getByRole('row').filter({ hasText: 'Begründung nötig' }).first();
	await row.getByRole('button', { name: 'Monat abschliessen' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Monat abschliessen' }).click();
	await expect(dialog.getByText('Bitte eine Begründung angeben', { exact: false })).toBeVisible();
	await dialog.getByLabel('Begründung der Abweichung').fill('Zusätzliche Einsätze nach Spitalaustritt');
	await dialog.getByRole('button', { name: 'Monat abschliessen' }).click();
	await expect(dialog).toBeHidden();
	await expect(table.getByText('Abgeschlossen').first()).toBeVisible();
});

test('the client file shows the order and lets planners edit it', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	await page.getByRole('region', { name: 'Leistungen pro Klientin' }).getByRole('link').first().click();
	await expect(page.getByRole('heading', { name: 'Ärztliche Verordnung' })).toBeVisible();
	await page.getByRole('button', { name: 'Verordnung bearbeiten' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel('Diagnosen').fill('Herzinsuffizienz, Hypertonie');
	await shot(page, `order-${page.viewportSize()!.width}`);
	await sheet.getByRole('button', { name: 'Verordnung speichern' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByText('Herzinsuffizienz, Hypertonie')).toBeVisible();
});
