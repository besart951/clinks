import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
import { layoutProblems } from './layout-probe.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the synthetic practice.');
for (const [width, height] of [
	[1440, 900],
	[390, 844],
	[320, 700],
	[844, 390],
]) {
	test(
		'previews a nursing contract and prepares a physiotherapy intake package at ' + width,
		{ tag: ['@contracts', '@spitex', '@physio'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			const dialog = page.getByRole('dialog');
			async function open(scope: string) {
				await page.setViewportSize({ width: 1440, height: 900 });
				const workspace = page.getByRole('button', { name: 'Arbeitsbereich' });
				const expand = page.getByRole('button', { name: 'Navigation ausklappen' });
				await expect(workspace.or(expand).first()).toBeVisible();
				if (await expand.isVisible()) await expand.click();
				await workspace.click();
				const tenant = scope === 'spitex' ? 'Stille Spitex Seeland' : 'Stille Physio';
				await page.getByRole('menuitem', { name: tenant, exact: true }).click();
				await expect(workspace).toContainText(tenant);
				await page.setViewportSize({ width, height });
				await page.goto('/#/contracts?tab=templates&scope=' + scope);
				const title = scope === 'spitex' ? 'Pflegevertrag' : 'Behandlungsvertrag';
				await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible();
				await expect(page.locator('tbody tr')).toHaveCount(17);
				await expect.poll(() => layoutProblems(page)).toEqual([]);
				await page.screenshot({ path: test.info().outputPath('templates-' + scope + '-' + width + '.png') });
				await page.getByRole('button', { name: 'Vorlagenbibliothek' }).click();
			}
			async function check() {
				await expect.poll(() => layoutProblems(page)).toEqual([]);
				expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBeTruthy();
			}
			await open('spitex');
			await dialog.getByRole('button', { name: /Vorschau.*Pflegevertrag/ }).click();
			await expect(dialog.getByText(/Franchise und Selbstbehalt/)).toBeVisible();
			await check();
			await page.screenshot({ path: test.info().outputPath('spitex-' + width + '.png') });
			await page.keyboard.press('Escape');
			await expect(dialog).toHaveCount(0);
			await open('physio');
			await dialog.getByRole('button', { name: /Auswahl übernehmen/ }).click();
			const alert = dialog.getByRole('alert');
			await expect(alert).toHaveText('Mindestens eine Vorlage wählen.');
			await expect(alert).toBeInViewport();
			await dialog.getByRole('button', { name: 'Aufnahmepaket' }).click();
			await expect(alert).toBeHidden();
			await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(2);
			await expect(dialog.getByRole('checkbox', { name: /Informationsaustausch/ })).not.toBeChecked();
			await dialog.getByRole('button', { name: /Auswahl übernehmen/ }).click();
			await expect(dialog).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Behandlungsvertrag', exact: true })).toBeVisible();
			await expect(page.locator('tbody tr')).toHaveCount(17);
			await page.goto('/#/physio');
			await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
			const section = page.locator('[id="section-patient.contracts"]');
			await section.getByRole('button', { name: 'Vertrag erstellen' }).click();
			await dialog.getByRole('button', { name: 'Aufnahmepaket' }).click();
			await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(2);
			const next = dialog.getByRole('button', { name: 'Weiter' });
			await next.click();
			const hours = dialog.getByRole('spinbutton', { name: /Absagefrist/ });
			await hours.fill('200');
			await next.click();
			await expect(hours).toBeFocused();
			await hours.fill('36');
			await check();
			await page.screenshot({ path: test.info().outputPath('physio-' + width + '.png') });
			await next.click();
			await expect(dialog.getByText('36', { exact: true })).toBeVisible();
			await dialog.getByRole('button', { name: 'Zur Unterschrift freigeben' }).click();
			const link = section.getByRole('textbox', { name: /Unterschriftslink/ });
			await expect(link).toHaveValue(/contract-sign/);
			const url = await link.inputValue();
			await section.getByRole('button', { name: /Nächstes Dokument/ }).click();
			await expect(dialog.getByRole('heading', { name: 'Datenschutzinformation' })).toBeVisible();
			await check();
			await page.goto(url);
			await expect(page.locator('.sign-paper')).toContainText('36 Stunden');
			await expect(page.locator('.sign-paper')).not.toContainText('{{');
		},
	);
}

test(
	'installs defaults from a chart and keeps archived starters out of the next visit',
	{ tag: ['@contracts', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
		const section = page.locator('[id="section-patient.contracts"]');
		// A normal press must reach the same button on release, even near the end of a freshly opened record.
		await section.getByRole('button', { name: 'Vertrag erstellen' }).click({ delay: 240 });
		await expect(
			page.getByRole('dialog').getByRole('radio', { name: 'Behandlungsvertrag', exact: true }),
		).toBeVisible();
		await page.goto('/#/contracts?tab=templates&scope=physio');
		await expect(page.locator('tbody tr')).toHaveCount(17);
		await page.getByRole('button', { name: 'Aktionen für «Behandlungsvertrag»' }).click();
		await page.getByRole('menuitem', { name: 'Vorlage löschen' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Vorlage löschen' }).click();
		await expect(page.locator('tbody tr')).toHaveCount(16);
		await page.reload();
		await expect(page.locator('tbody tr')).toHaveCount(16);
		await expect(page.getByRole('button', { name: 'Behandlungsvertrag', exact: true })).toHaveCount(0);
	},
);

test(
	'reads a long template name with its scope and reaches layout from the phone header',
	{ tag: '@contracts' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 844 });
		await page.goto('/#/contracts?tab=templates&scope=physio');
		const listing = page.getByRole('table');
		const row = listing.getByRole('row').filter({ hasText: 'Behandlungsvertrag' }).first();
		await expect(row).toBeVisible();
		await expect(row.getByText('Physio', { exact: true })).toHaveCount(0);
		const actions = row.getByRole('button', { name: /Aktionen für/ });
		await expect(actions).toHaveCSS('opacity', '1');
		await page.getByRole('button', { name: 'Alle', exact: true }).click();
		await expect(row.getByText('Physio', { exact: true }).filter({ visible: true })).toBeVisible();
		await row.getByRole('button', { name: 'Behandlungsvertrag', exact: true }).click();
		const layout = page.getByRole('button', { name: /Physio · A4-Dokument/ });
		await layout.focus();
		await layout.press('Enter');
		const active = page.getByRole('tab', { name: 'Layout & Versand' });
		await expect(active).toBeFocused();
		await expect(active).toBeInViewport({ ratio: 0.95 });
		await expect(active).toHaveAttribute('aria-selected', 'true');
		await active.press('ArrowLeft');
		await expect(page.getByRole('tab', { name: 'Felder' })).toBeFocused();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	},
);
