import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers';

test.skip(
	!!process.env.VITE_API_URL,
	'Uses the populated physio demo workspace; the API path is in the integration test.',
);

const shots = process.env.CARE_SHOTS;
async function shot(page: Page, name: string) {
	if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

/** Picks patients until one has an unbilled physio appointment and a prescription, and adds the appointment. */
async function invoiceFromAppointment(page: Page) {
	for (let option = 1; option < 20; option++) {
		await page.goto('/#/finance/invoices/new');
		await page.getByRole('combobox').first().click();
		await page.getByRole('option').nth(option).click();
		const add = page.getByRole('button', { name: 'Hinzufügen', exact: true }).first();
		if (!(await add.isVisible().catch(() => false))) continue;
		await add.click();
		const prescription = page.getByLabel('Verordnung', { exact: true });
		if (!(await page.getByRole('heading', { name: 'Fallangaben' }).isVisible())) continue;
		if ((await prescription.textContent())?.includes('Ohne Verordnung')) continue;
		return;
	}
	throw new Error('no patient with an unbilled appointment and a prescription');
}

test(
	'bills physio appointments by tariff, checks them and downloads XML and Rückforderungsbeleg',
	{ tag: ['@finance', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await invoiceFromAppointment(page);
		const lines = page.getByRole('region', { name: 'Positionen' }).or(page.locator('#invoice-lines'));
		await expect(lines.getByText(/312 · 73\d\d/).first()).toBeVisible();
		await expect(lines.getByText(/TP × 1\.13/).first()).toBeVisible();

		// The check names what is missing and blocks issuing until it is set.
		const check = page.getByRole('region', { name: 'Prüfung' });
		await expect(check.getByText('Geschlecht laut Versicherung fehlt')).toBeVisible();
		await shot(page, `physio-editor-${page.viewportSize()!.width}`);
		await page.getByRole('button', { name: 'Rechnung stellen' }).click();
		await expect(page.getByText('Die Prüfung hat Fehler gefunden', { exact: false }).first()).toBeVisible();
		await page.getByRole('radio', { name: 'Weiblich' }).click();
		await expect(check.getByText('Geschlecht laut Versicherung fehlt')).toBeHidden();
		await page.getByRole('button', { name: 'Rechnung stellen' }).click();

		const panel = page.getByText('Physio-Abrechnung').locator('xpath=ancestor::*[@data-slot="card"][1]');
		await expect(panel.getByText('Rechnung ausgestellt')).toBeVisible();
		await shot(page, `physio-detail-${page.viewportSize()!.width}`);
		const number = (await page.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
		const xml = page.waitForEvent('download');
		await panel.getByRole('button', { name: 'XML (generalInvoice 5.0)' }).click();
		const xmlFile = await xml;
		expect(xmlFile.suggestedFilename()).toBe(`generalInvoice ${number}.xml`);
		const reclaim = page.waitForEvent('download');
		await panel.getByRole('button', { name: 'Rückforderungsbeleg' }).click();
		expect((await reclaim).suggestedFilename()).toBe(`Rueckforderungsbeleg ${number}.pdf`);
		// The archived PDF is the slip too.
		await expect(page.getByText('PDF/A archiviert')).toBeVisible();
	},
);

test('keeps the tariff catalog in the settings', { tag: ['@finance', '@physio', '@settings'] }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/settings/tariffs');
	await expect(page.getByRole('heading', { name: 'Tarifkatalog', level: 1 })).toBeVisible();
	// The practice's values save one by one, in place; a point value is a group with its own button.
	const practice = page.getByRole('region', { name: 'Praxis', exact: true });
	await expect(practice.getByRole('button', { name: 'Speichern', exact: true })).toHaveCount(0);
	await practice.getByText('GLN der Praxis', { exact: true }).locator('xpath=..').getByRole('button').first().click();
	const gln = practice.getByRole('textbox', { name: 'GLN der Praxis' });
	await gln.fill('7601000000003');
	await gln.press('Enter');
	await expect(page.getByText('Die GLN hat 13 Ziffern und beginnt mit 76.')).toBeVisible();
	await gln.fill('7601000000002');
	await gln.press('Enter');
	await expect(page.getByText('GLN der Praxis gespeichert')).toBeVisible();
	await page.getByRole('button', { name: 'Taxpunktwert hinzufügen' }).click();
	await page.getByLabel('TPW in CHF').fill('1.15');
	await page.getByLabel('Gültig ab').fill('2027-01-01');
	await page.getByRole('button', { name: 'Taxpunktwert speichern' }).click();
	await expect(page.getByText(/^Taxpunktwert [A-Z]{2} gespeichert$/)).toBeVisible();
	await expect(practice.getByText('1.15')).toBeVisible();
	await expect(page.getByRole('region', { name: 'Tarifstruktur Physiotherapie 2026' }).getByText('7301')).toBeVisible();
	const search = page.getByRole('searchbox', { name: 'Code oder Tarif suchen' });
	await page.setViewportSize({ width: 320, height: 844 });
	await search.fill('7301');
	await expect(page.getByRole('table', { name: /Tarifstruktur/ }).getByRole('rowheader')).toHaveCount(1);
	const points = page
		.getByRole('table', { name: /Tarifstruktur/ })
		.getByRole('row')
		.last()
		.getByRole('cell')
		.last();
	expect(
		await points.evaluate((cell) => {
			const range = document.createRange();
			range.selectNodeContents(cell);
			return range.getClientRects().length;
		}),
	).toBe(1);

	await expect(points).toHaveText('48');
	// Include the material price column. A single search hit has more room for the description.
	await search.clear();
	await expect(page.getByRole('cell', { name: 'zum Einstandspreis' })).toBeVisible();
	await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
	const description = page.getByRole('cell', { name: 'Sitzungspauschale allgemeine Physiotherapie' });
	await expect(description).toBeVisible();
	const wraps = await description.evaluate((cell) => {
		const range = document.createRange();
		const first = cell.firstChild!;
		range.setStart(first, 0);
		range.setEnd(first, 'Sitzungspauschale'.length);
		return range.getClientRects().length;
	});
	expect(wraps).toBe(1);

	await page.locator('html').evaluate((root) => root.style.removeProperty('font-size'));
	await search.fill('kein Treffer');
	await expect(page.getByText('Keine Treffer.', { exact: true })).toBeVisible();
	await search.clear();
	await shot(page, `tariffs-${page.viewportSize()!.width}`);
});
