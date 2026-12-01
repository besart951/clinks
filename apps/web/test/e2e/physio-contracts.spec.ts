import { expect, test } from '@playwright/test';
import { failOnCspViolations } from './csp-guard.ts';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the Physio practice in the browser demo.');
failOnCspViolations();

for (const width of [320, 1024, 1440]) {
	test(`issues a patient contract from a practice template and revokes the link at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: width === 320 ? 710 : 768 });
		// In clinics clipboard access may be disabled. The original URL remains selectable.
		await page.addInitScript(() =>
			Object.defineProperty(navigator, 'clipboard', {
				configurable: true,
				value: { writeText: () => Promise.reject(new Error('denied')) },
			}),
		);
		await signIn(page);
		await page.goto('/#/physio');
		await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
		const section = page.locator('[id="section-patient.contracts"]');
		await section.getByText('Praxisvorlagen', { exact: true }).click();
		await section.getByRole('button', { name: 'Vorlage erstellen' }).click();
		let dialog = page.getByRole('dialog', { name: 'Vorlage erstellen' });
		await dialog.getByLabel('Vertragstitel').fill('Empfang und Behandlungsvereinbarung');
		await dialog.getByLabel('Vertragstext').fill('Text der Praxisvorlage.\nZweiter Absatz.');
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(dialog).toBeHidden();
		await section.getByRole('button', { name: 'Vertrag erstellen' }).click();
		dialog = page.getByRole('dialog', { name: 'Vertrag erstellen' });
		await dialog.getByRole('combobox', { name: 'Vorlage' }).click();
		await page.getByRole('option', { name: 'Empfang und Behandlungsvereinbarung' }).click();
		const body = dialog.getByLabel('Vertragstext');
		await expect(body).toHaveValue('Text der Praxisvorlage.\nZweiter Absatz.');
		await body.fill('Individuelle Fassung für die Behandlung.');
		const box = await body.boundingBox();
		expect(box!.x).toBeGreaterThanOrEqual(0);
		expect(box!.x + box!.width).toBeLessThanOrEqual(width);
		const screenshotPath = test.info().outputPath('contract-review-' + width + '.png');
		await page.screenshot({ path: screenshotPath });
		await test.info().attach('contract-review-' + width, { path: screenshotPath, contentType: 'image/png' });
		await dialog.getByRole('button', { name: 'Zur Unterschrift freigeben' }).click();
		const link = section.getByRole('textbox', { name: 'Unterschriftslink', exact: true });
		await expect(link).toHaveValue(/#\/physio-sign\/[\w-]{43}$/u);
		const url = await link.inputValue();
		await section.getByRole('button', { name: 'Unterschriftslink kopieren' }).click();
		await expect(link).toBeFocused();
		await expect(link).toHaveValue(url);
		await section.getByRole('button', { name: 'Link widerrufen' }).click();
		dialog = page.getByRole('dialog', { name: 'Link widerrufen' });
		await dialog.getByRole('button', { name: 'Link widerrufen' }).click();
		await expect(link).toHaveCount(0);
		await expect(section.getByText(/Widerrufen ·/u)).toBeVisible();
		await section.getByRole('button', { name: 'Vorlage «Empfang und Behandlungsvereinbarung» löschen' }).click();
		dialog = page.getByRole('dialog', { name: 'Vorlage löschen' });
		await dialog.getByRole('button', { name: 'Vorlage löschen' }).click();
		await expect(
			section.getByRole('button', { name: 'Vorlage «Empfang und Behandlungsvereinbarung» bearbeiten' }),
		).toHaveCount(0);
		await expect(section.getByText('Empfang und Behandlungsvereinbarung', { exact: true })).toHaveCount(1);
	});
}
