import { expect, test, type Page } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function documentCaptureTests() {
	const scanPhoto = Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAADwAAABQCAIAAADKqIEEAAAAkklEQVR4Xu3bsQkDMRBFwbvDxagE9R+pLOPQyYUDC28a0Oexqe611jXNM23wT6OVSiuVViqtfN4fOueoJX/23i/vdh5KpZVKK5VWKq1UWqm0Umml0kqllUorlVYqrVRaqbRSaaXSSqWVSiuVViqtVFqptFJppdJKpZVKK5VWKq2MLH33+wIZeR6NViqtVFoZWfoL6jcEkd0RupUAAAAASUVORK5CYII=',
		'base64',
	);

	// «Teilen → CLinks»: the service worker stores the files before opening the page.
	async function receiveSharedFiles(page: Page, names: string[]) {
		await page.evaluate(async (files) => {
			const cache = await caches.open('clinks-shared-files');
			for (const name of files) {
				await cache.put(
					new URL('shared/' + name, location.href).href,
					new Response(name, { headers: { 'content-type': 'text/plain', 'x-file-name': encodeURIComponent(name) } }),
				);
			}
		}, names);
		await page.goto('/#/documents?shared=1');
		return page.getByRole('dialog', { name: 'In CLinks speichern' });
	}

	test('receives multiple files from another app on a phone', { tag: ['@documents', '@sync'] }, async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await signIn(page);
		const names = Array.from({ length: 6 }, (_, index) => 'Überweisung-' + 'Befund'.repeat(9) + '-' + index + '.txt');
		const shared = await receiveSharedFiles(page, names);
		await expect(shared).toHaveAccessibleDescription('6 Dateien wurden mit CLinks geteilt. Wähle den Ordner dafür.');
		const items = shared.getByRole('listitem');
		await expect(items).toHaveCount(names.length);
		for (const name of names) {
			const label = shared.getByText(name, { exact: true });
			expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(
				true,
			);
		}
		const list = shared.getByRole('region', { name: 'Dateien' });
		await expect(list).toHaveAttribute('tabindex', '0');
		await list.press('End');
		await expect(items.last()).toBeInViewport({ ratio: 0.95 });
		const folder = shared.getByRole('combobox', { name: 'Ordner' });
		await page.keyboard.press('Tab');
		await expect(folder).toBeFocused();
		await folder.click();
		await page.getByRole('option', { name: 'Verträge' }).click();
		await expect(folder).toContainText('Verträge');
		await shared.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(shared).toBeHidden();
	});

	test(
		'scans two pages into one PDF, takes files shared into CLinks and keeps a folder offline',
		{ tag: ['@documents', '@sync'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/documents');
			await page.getByRole('button', { name: 'Scannen' }).click();
			const scan = page.getByRole('dialog', { name: 'Scannen' });
			const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: scanPhoto });
			await scan.getByLabel('Seite fotografieren').setInputFiles([photo('seite-1.png'), photo('seite-2.png')]);
			await expect(scan.getByRole('img', { name: 'Seite 2' })).toBeVisible();
			await scan.getByRole('button', { name: 'Drehen' }).first().click();
			await scan.getByLabel('Name').fill('Arztzeugnis');
			await scan.getByRole('button', { name: 'Als PDF speichern (2 Seiten)' }).click();
			await expect(page.getByText('«Arztzeugnis.pdf» hochgeladen')).toBeVisible();
			await expect(page.getByRole('list', { name: 'Dateien' })).toContainText('Arztzeugnis.pdf');

			const uploaded = page.getByRole('list', { name: 'Dateien' }).getByText('Arztzeugnis.pdf', { exact: true });
			await uploaded.click();
			const pane = page.getByRole('complementary', { name: /Arztzeugnis/ });
			await expect(pane.locator('figure[aria-busy="false"] canvas')).toBeVisible();
			await pane.getByRole('button', { name: 'Vorschau' }).click();
			const preview = page.getByRole('dialog', { name: 'Arztzeugnis.pdf' });
			await expect(preview.locator('figure[aria-busy="false"] canvas')).toBeVisible();
			await page.keyboard.press('Escape');

			const shared = await receiveSharedFiles(page, ['Labor.txt']);
			await expect(shared).toHaveAccessibleDescription('Eine Datei wurde mit CLinks geteilt. Wähle den Ordner dafür.');
			await expect(shared).toContainText('Labor.txt');
			await expect(shared.getByRole('region', { name: 'Dateien' })).not.toHaveAttribute('tabindex', '0');
			await shared.getByRole('button', { name: 'Speichern' }).click();
			const panel = page.getByRole('region', { name: 'Upload-Details' });
			await expect(panel).toContainText('1 von 1 gespeichert');
			await expect(panel).toContainText('Labor.txt');
			await expect(page.getByRole('list', { name: 'Dateien' })).toContainText('Labor.txt');

			// Offline: the folder's files are marked as kept on the device.
			await page.getByRole('button', { name: 'Aktionen für «Verträge»' }).last().click();
			await page.getByRole('menuitem', { name: 'Offline verfügbar machen' }).click();
			await expect(page.getByText('«Verträge» ist auf diesem Gerät offline verfügbar')).toBeVisible();
			await page
				.getByRole('navigation', { name: 'Ordner' })
				.getByRole('button', { name: /^Verträge/ })
				.click();
			await expect(page.getByRole('list', { name: 'Dateien' }).getByLabel('Offline verfügbar').first()).toBeVisible();
		},
	);
}
