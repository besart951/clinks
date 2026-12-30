import { expect, test } from '@playwright/test';
import { signIn, waitForToastGone } from '../helpers.ts';

export function documentsTests() {
	test(
		'names new folders right in the tree and moves a folder by drag & drop',
		{ tag: '@documents' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/documents');
			const tree = page.getByRole('navigation', { name: 'Ordner', exact: true });
			// The header is interactive before the asynchronously loaded tree is mounted.
			await expect(tree).toBeVisible();
			// «Neuer Ordner» opens a name field in the tree, not a dialog; Enter creates the folder.
			for (const name of ['Projekt Alpha', 'Ablage Beta']) {
				await page.getByRole('button', { name: 'Neuer Ordner' }).first().click();
				const field = tree.getByRole('textbox', { name: 'Name des neuen Ordners in «Alle Dateien»' });
				await expect(field).toBeFocused();
				await expect(page.getByRole('dialog')).toHaveCount(0);
				await field.fill(name);
				await field.press('Enter');
				await expect(tree.getByRole('button', { name: name, exact: true })).toBeVisible();
				await expect(field).toHaveCount(0);
			}
			// A subfolder: the field appears under its parent, which opens; Escape cancels.
			await tree.getByRole('button', { name: 'Unterordner in «Projekt Alpha» anlegen' }).click();
			await tree.getByRole('textbox').press('Escape');
			await expect(tree.getByRole('textbox')).toHaveCount(0);
			await tree.getByRole('button', { name: 'Unterordner in «Projekt Alpha» anlegen' }).click();
			await tree.getByRole('textbox', { name: 'Name des neuen Ordners in «Projekt Alpha»' }).fill('Offerten Gamma');
			await tree.getByRole('button', { name: 'Speichern' }).click();
			await expect(tree.getByRole('button', { name: 'Ordner «Projekt Alpha» zuklappen' })).toBeVisible();
			await expect(tree.getByRole('button', { name: 'Offerten Gamma', exact: true })).toBeVisible();
			// Renaming works the same way, from the folder's menu.
			await tree.getByRole('button', { name: 'Aktionen für «Ablage Beta»' }).click();
			await page.getByRole('menuitem', { name: 'Umbenennen' }).click();
			const rename = tree.getByRole('textbox', { name: 'Neuer Name für «Ablage Beta»' });
			await expect(rename).toHaveValue('Ablage Beta');
			await rename.fill('Ablage Delta');
			await rename.press('Enter');
			await expect(tree.getByRole('button', { name: 'Ablage Delta', exact: true })).toBeVisible();
			await tree
				.getByRole('listitem')
				.filter({ has: page.getByRole('button', { name: 'Ablage Delta', exact: true }) })
				.locator('[draggable="true"]')
				.dragTo(tree.getByRole('button', { name: 'Offerten Gamma', exact: true }));
			await expect(page.getByText('Ordner «Ablage Delta» verschoben')).toBeVisible();
			await tree.getByRole('button', { name: 'Ablage Delta', exact: true }).click();
			await expect(page.getByRole('navigation', { name: 'Ordnerpfad' })).toContainText('Projekt Alpha');
			await expect(page.getByRole('navigation', { name: 'Ordnerpfad' })).toContainText('Offerten Gamma');
		},
	);

	test('connects an own Infomaniak bucket per tenant', { tag: ['@documents', '@settings'] }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/storage');
		await expect(page.getByRole('heading', { level: 1, name: 'Dokumentenspeicher' })).toBeVisible();
		// The CLinks storage is the recommended default; an own bucket opens on request.
		await expect(page.getByRole('radio', { name: /^CLinks-Speicher \(empfohlen\)/ })).toBeChecked();
		await expect(page.getByRole('radio', { name: 'Infomaniak Object Storage' })).toBeHidden();
		await page.locator('summary', { hasText: 'Eigenen Speicher verbinden' }).click();
		await page.getByRole('radio', { name: 'Infomaniak Object Storage' }).check();
		await expect(page.getByRole('radio', { name: /^CLinks-Speicher/ })).not.toBeChecked();
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('textbox', { name: 'Bucket' })).toBeFocused();
		await waitForToastGone(page, 'Bitte überprüfe die eingegebenen Daten.');
		await page.getByRole('textbox', { name: 'Bucket' }).fill('stille-physio-docs');
		await page.getByLabel('Access Key ID').fill('EC2ACCESS');
		await page.getByLabel('Secret Access Key').fill('top-secret-9876');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByText('Speicher-Einstellungen gespeichert.')).toBeVisible();
		await expect(page.getByText('Gespeichert (endet auf 9876)')).toBeVisible();
		await expect(page.getByLabel('Secret Access Key')).toHaveValue('');
		await waitForToastGone(page, 'Speicher-Einstellungen gespeichert.');
		await page.getByRole('button', { name: 'Verbindung testen' }).click();
		await expect(page.getByText('Verbindung zum Bucket funktioniert.')).toBeVisible();
	});

	test(
		'marks files with a click, opens them with a double click and moves several at once',
		{ tag: '@documents' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/documents');
			// The search lists the files of every folder.
			await page.getByRole('searchbox', { name: 'Dateien suchen' }).fill('.');
			const rows = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
			const first = rows.nth(0);
			const name = (await first.getByRole('button').first().innerText()).split('\n')[0].trim();
			await first.getByRole('button').first().click();
			await expect(first.getByRole('button').first()).toHaveAttribute('aria-current', 'true');
			await expect(page.getByRole('dialog')).toHaveCount(0);
			await first.getByRole('button').first().dblclick();
			await expect(page.getByRole('dialog', { name })).toBeVisible();
			await page.keyboard.press('Escape');
			// Shift-click picks the range; the bar's menu moves all of them.
			await rows
				.nth(1)
				.getByRole('button')
				.first()
				.click({ modifiers: ['Shift'] });
			const bar = page.getByRole('region', { name: 'Auswahl' });
			await expect(bar).toContainText('2 ausgewählt');
			await bar.getByRole('button', { name: 'Weitere Aktionen' }).click();
			await page.getByRole('menuitem', { name: 'Verschieben nach' }).click();
			// «Belege» holds no files yet, so both move.
			await page.getByRole('menuitem', { name: 'Belege', exact: true }).click();
			await expect(page.getByText('2 Dateien verschoben')).toBeVisible();
			await page.getByRole('button', { name: 'Rückgängig' }).click();
			await expect(rows.filter({ hasText: name })).toHaveCount(1);
		},
	);

	test(
		'shows files as tiles, sorts them, previews the marked one and pins folders like Explorer',
		{ tag: '@documents' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/documents');
			const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
			// Pinning a folder puts it at the top of the sidebar.
			await page.getByRole('button', { name: 'Aktionen für «Formulare»' }).last().click();
			await page.getByRole('menuitem', { name: 'Anheften' }).click();
			await expect(page.getByRole('navigation', { name: 'Schnellzugriff' })).toContainText('Formulare');
			// Dropping a file on a step of the path moves it there.
			await page.getByRole('navigation', { name: 'Schnellzugriff' }).getByRole('button', { name: 'Formulare' }).click();
			await files
				.first()
				.dragTo(page.getByRole('navigation', { name: 'Ordnerpfad' }).getByRole('button', { name: 'Alle Dateien' }));
			await expect(page.getByText('Verschoben', { exact: true })).toBeVisible();

			await page.getByRole('navigation', { name: 'Ordnerpfad' }).getByRole('button', { name: 'Alle Dateien' }).click();
			await page.getByRole('searchbox', { name: 'Dateien suchen' }).fill('.');
			await page.getByRole('button', { name: 'Sortieren nach Grösse' }).click();
			await expect(page.getByRole('button', { name: 'Sortieren nach Grösse' })).toHaveAttribute('aria-pressed', 'true');
			// A marked file shows beside the list; opening it counts it under «Zuletzt geöffnet».
			await files.first().getByRole('button').first().click();
			const name = (await files.first().getByRole('button').first().innerText()).split('\n')[0].trim();
			await expect(page.getByRole('complementary', { name: `Details zu ${name}` })).toBeVisible();
			await files.first().getByRole('button').first().dblclick();
			await expect(page.getByRole('dialog', { name })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.getByRole('dialog', { name })).toBeHidden();
			await expect(
				page
					.getByRole('navigation', { name: 'Schnellzugriff' })
					.getByRole('button', { name: /^Zuletzt geöffnet\s*1$/ }),
			).toBeVisible();
			// Several files download as one ZIP.
			await page.keyboard.press('ControlOrMeta+a');
			const download = page.waitForEvent('download');
			await page
				.getByRole('region', { name: 'Auswahl' })
				.getByRole('button', { name: 'Als ZIP herunterladen' })
				.click();
			expect((await download).suggestedFilename()).toBe('Alle Dateien.zip');
			await page.keyboard.press('Escape');
			// Tiles: the same files with a picture.
			await page.getByRole('button', { name: 'Karten' }).click();
			await expect(files.first().locator('img, svg').first()).toBeVisible();
			await page.getByRole('button', { name: 'Tabelle' }).click();
		},
	);

	test(
		'finds a file by its text and shares it by a link that works without an account',
		{ tag: '@documents' },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.goto('/#/documents');
			await page.getByRole('searchbox', { name: 'Dateien suchen' }).fill('Laufzeit');
			const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
			await expect(files).toHaveCount(1);
			await expect(files.first()).toContainText('Mietvertrag Praxis.txt');
			await expect(files.first()).toContainText('Laufzeit bis 2029');

			await files.first().click({ button: 'right' });
			await page.getByRole('menuitem', { name: 'Teilen-Link' }).click();
			const dialog = page.getByRole('dialog', { name: 'Teilen-Link' });
			await dialog.getByRole('button', { name: '1 Woche' }).click();
			await dialog.getByRole('button', { name: 'Link erstellen' }).click();
			const link = await dialog.getByRole('textbox', { name: 'Link zum Teilen' }).inputValue();
			expect(link).toMatch(/#\/share\/[0-9a-f]{32}$/);
			await expect(dialog.getByRole('region', { name: 'Aktive Links' })).toContainText('0× geöffnet');
			await page.keyboard.press('Escape');

			await page.goto(link.slice(link.indexOf('#') - 1).replace(/^\//, '/'));
			await expect(page.getByRole('heading', { name: 'Mietvertrag Praxis.txt' })).toBeVisible();
			await page.setViewportSize({ width: 320, height: 760 });
			const preview = page.getByRole('button', { name: 'Vorschau', exact: true });
			await preview.press('Enter');
			await expect(page.getByRole('dialog')).toContainText('Laufzeit bis 2029');
			await page.keyboard.press('Escape');
			await expect(preview).toBeFocused();
			const download = page.waitForEvent('download');
			await page.getByRole('button', { name: 'Herunterladen' }).click();
			expect((await download).suggestedFilename()).toBe('Mietvertrag Praxis.txt');
			// The original URL may still be open, but the next action must validate access again.
			const now = await page.evaluate(() => Date.now());
			await page.clock.setFixedTime(new Date(now + 8 * 86400000));
			await preview.click();
			await expect(page.getByRole('alert')).toContainText('Dieser Link gilt nicht mehr');
			await expect(page.getByRole('main')).not.toContainText('Mietvertrag Praxis');
			await expect(page.getByRole('dialog')).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Herunterladen' })).toHaveCount(0);
		},
	);

	for (const width of [390, 1440]) {
		test.describe('document selection ' + width, () => {
			test.use({
				viewport: { width, height: width === 390 ? 844 : 900 },
				hasTouch: width === 390,
				isMobile: width === 390,
			});
			test(
				'compares file contents in the current folder and wraps long names',
				{ tag: '@documents' },
				async ({ page }) => {
					await signIn(page);
					await page.goto('/#/documents');
					const input = page.locator('input[type=file]').first();
					const name = 'Bericht'.repeat(18) + '.txt';
					const file = (value: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(value) });
					const list = page.getByRole('list', { name: 'Dateien' });
					const panel = page.getByRole('region', { name: 'Upload-Details' });
					await input.setInputFiles(file('Plan A'));
					await expect(list.getByText(name, { exact: true })).toHaveCount(1);
					await input.setInputFiles(file('Plan A'));
					await expect(panel).toContainText('Identische Datei');
					await expect(list.getByText(name, { exact: true })).toHaveCount(1);
					await input.setInputFiles(file('Plan B'));
					await expect(list.getByText(name, { exact: true })).toHaveCount(2);
					await expect(panel).toContainText('1 von 1 gespeichert');
					expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
					await panel.getByRole('button').click();
					await expect(panel).toHaveCount(0);
				},
			);
		});
	}
}
