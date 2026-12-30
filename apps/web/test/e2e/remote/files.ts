import { api, mailFor } from '../remote-http.ts';
import { signInOnDevice, signUpAndOnboard, password } from '../remote-access.ts';
import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { test } from './devices.ts';

export function filesTests() {
	for (const width of [1440, 390]) {
		test.describe('document transport ' + width, () => {
			test.use({
				viewport: { width, height: width === 390 ? 844 : 900 },
				hasTouch: width === 390,
				isMobile: width === 390,
			});
			test(
				'uploads directly and relays a blocked file without losing the original',
				{ tag: ['@documents', '@sync'] },
				async ({ page, openDevice }) => {
					test.skip(!process.env.TEST_VERSIONED_FILES, 'Requires a versioned test bucket');
					test.setTimeout(110000);
					const tap = width === 390;
					const shots = process.env.DOC_SHOTS;
					async function shot(key: string) {
						if (shots) await page.screenshot({ animations: 'disabled', path: `${shots}/${key}-${width}.png` });
						expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
					}
					const email = `transfers-${width}-${Date.now()}@example.ch`;
					await signUpAndOnboard(page, email, 'Dokumente Seeland');
					await page.goto('/#/documents');
					const input = page.locator('input[type=file]').first();
					const panel = page.getByRole('region', { name: 'Upload-Details' });
					const list = page.getByRole('list', { name: 'Dateien' });
					const first = list.getByText('Termin.txt', { exact: true });
					let stop = false,
						successful = 0,
						blocked = 0,
						relayed = 0;
					const bucket = process.env.S3_ENDPOINT ?? 'http://localhost:9000';
					page.on('response', (response) => {
						if (response.url().startsWith(bucket) && response.request().method() === 'PUT' && response.ok())
							successful++;
					});
					await page.route(bucket + '/**', async (route) => {
						if (stop) {
							blocked++;
							return route.abort('failed');
						}
						return route.continue();
					});
					page.on('request', (request) => {
						if (
							request.url().endsWith('/sync/write') &&
							JSON.stringify(request.postDataJSON()).includes('data:text/plain;base64,')
						)
							relayed++;
					});
					const text = (name: string, value: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(value) });
					await input.setInputFiles([
						text('Termin.txt', 'Dienstag 10 Uhr'),
						text('Kopie.txt', 'Dienstag 10 Uhr'),
						text('Leer.txt', ''),
						text('Test.exe', 'Fehler'),
						text('Viel.txt', 'A'.repeat(1000001)),
					]);
					await expect(panel).toContainText('1 von 5 gespeichert', { timeout: 25000 });
					await expect(panel).toContainText('Identische Datei');
					await expect(panel).toContainText('Datei ist leer');
					await expect(panel).toContainText('Dateityp');
					await expect(panel).toContainText('grösser als 1 MB');
					await expect(first).toBeVisible();
					expect(successful).toBe(1);
					expect(relayed).toBe(0);
					await shot('group');
					stop = true;
					if (tap) await input.setInputFiles(text('Ersatz.txt', 'Verbindung unterbrochen'));
					else {
						const transfer = await page.evaluateHandle(() => {
							const data = new DataTransfer();
							data.items.add(new File(['Verbindung unterbrochen'], 'Ersatz.txt', { type: 'text/plain' }));
							return data;
						});
						await page.locator('[aria-label="Dateien hier ablegen"]').dispatchEvent('drop', { dataTransfer: transfer });
						await transfer.dispose();
					}
					await expect(panel).toContainText('1 von 1 gespeichert', { timeout: 25000 });
					expect(blocked).toBeGreaterThan(0);
					expect(relayed).toBe(1);
					await page.reload();
					await expect(first).toBeVisible({ timeout: 15000 });
					const second = list.getByText('Ersatz.txt', { exact: true });
					await expect(second).toBeVisible();
					if (tap) await second.tap();
					else await second.dblclick();
					const preview = page.getByRole('dialog', { name: 'Ersatz.txt', exact: true });
					const original = page.getByRole('dialog', { name: 'Termin.txt', exact: true });
					const versions = page.getByRole('dialog', { name: 'Versionen', exact: true });
					const trash = page.getByRole('dialog', { name: 'Papierkorb', exact: true });
					await expect(preview).toContainText('Verbindung unterbrochen');
					// The synced reference can arrive while the preview still shows the local file.
					await expect(preview.getByRole('button', { name: 'Versionen' })).toBeVisible({ timeout: 15000 });
					await shot('preview');
					const download = page.waitForEvent('download');
					await preview.getByRole('button', { name: 'Herunterladen' }).click();
					const saved = await download;
					expect(saved.suggestedFilename()).toBe('Ersatz.txt');
					expect(readFileSync(await saved.path(), 'utf8')).toBe('Verbindung unterbrochen');
					await page.keyboard.press('Escape');
					await expect(preview).toBeHidden();
					if (tap) {
						await first.tap();
						await original.getByRole('button', { name: 'Versionen' }).tap();
					} else {
						await first.click({ button: 'right' });
						await page.getByRole('menuitem', { name: 'Versionen' }).click();
					}
					await versions.getByLabel('Neue Version hochladen').setInputFiles(text('Neu.txt', 'Mittwoch 16 Uhr'));
					await expect(versions.getByRole('listitem')).toHaveCount(2, { timeout: 12000 });
					await shot('versions');
					// Both revisions are 15 bytes. Check the content on first open, not just a size or version count.
					async function reopen(expected: string) {
						// The outgoing preview can still be animating while the versions dialog is open.
						if (tap) await versions.getByRole('button', { name: 'Schliessen', exact: true }).tap();
						else await page.keyboard.press('Escape');
						await expect(versions).toBeHidden();
						if (tap) await first.tap();
						else await first.dblclick();
						await expect(original.getByText(expected, { exact: true })).toBeVisible();
					}
					await reopen('Mittwoch 16 Uhr');
					await original.getByRole('button', { name: 'Versionen' }).click();
					await versions.getByRole('button', { name: 'Wiederherstellen' }).click();
					await expect(versions.getByRole('listitem')).toHaveCount(3);
					await reopen('Dienstag 10 Uhr');
					await shot('restored');
					if (tap) await original.getByRole('button', { name: 'Löschen' }).tap();
					else {
						await page.keyboard.press('Escape');
						await first.click({ button: 'right' });
						await page.getByRole('menuitem', { name: 'Löschen' }).click();
					}
					await expect(first).toHaveCount(0);
					await page.getByRole('button', { name: 'Papierkorb', exact: true }).click();
					await expect(trash).toContainText('Termin.txt', { timeout: 18000 });
					await shot('trash');
					await trash.getByRole('button', { name: 'Datei wiederherstellen' }).click();
					await expect(first).toBeVisible({ timeout: 15000 });
					if (tap) await first.tap();
					else await first.dblclick();
					await expect(original).toContainText('Dienstag 10 Uhr');
					await page.keyboard.press('Escape');
					await page.locator('summary:visible').filter({ hasText: 'Speicher' }).first().click();
					await expect(page.getByText(/von 1 GB belegt/).filter({ visible: true })).toBeVisible();
					await shot('usage');
					// A locally queued file must survive a reload before the API becomes available again.
					let paused = true;
					await page.route('**/documents/*/upload', (route) => (paused ? route.abort('failed') : route.continue()));
					await input.setInputFiles(text('Warteschlange.txt', 'Nach dem Neustart'));
					await expect(panel).toContainText('Unterbrochen', { timeout: 15000 });
					await page.reload();
					await expect(list.getByText('Warteschlange.txt', { exact: true })).toBeVisible({ timeout: 15000 });
					paused = false;
					const laptop = await openDevice(email);
					try {
						await laptop.goto('/#/documents');
						await expect(laptop.getByText('Warteschlange.txt', { exact: true })).toBeVisible({ timeout: 30000 });
					} finally {
						await laptop.context().close();
					}
					// Show a small workspace budget without filling a gigabyte of storage in CI.
					await page.route('**/documents/usage', (route) => route.fulfill({ json: { used: 99, limit: 100 } }));
					const usage = page.waitForResponse('**/documents/usage');
					await page.reload();
					await usage;
					await expect(first).toBeVisible({ timeout: 10000 });
					await input.setInputFiles(text('Zu gross.txt', 'xx'));
					await expect(panel).toContainText('Speicher dieses Arbeitsbereichs ist voll');
					await expect(list.getByText('Zu gross.txt')).toHaveCount(0);
					await shot('quota');
					// Give a separate user read-only access and check the actions in the opened preview.
					const token = (
						await api<{ session: { accessToken: string } }>('POST', '/auth/sign-in', { body: { email, password } })
					).session.accessToken;
					const readerEmail = 'read-' + email;
					const role = await api<{ id: string }>('POST', '/tenant/roles', {
						token,
						body: { id: null, name: 'Dokumente lesen', permissions: ['documents.read'] },
					});
					await api('POST', '/tenant/invitations', { token, body: { email: readerEmail, roleId: role.id } });
					const invitation = /invitation\/([A-Za-z0-9_%-]+)/.exec(await mailFor(readerEmail, /Einladung/))![1];
					await api('POST', `/invitations/${invitation}/accept`, {
						body: { firstName: 'René', lastName: 'Leser', password },
					});
					const reader = await page
						.context()
						.browser()!
						.newContext({ viewport: page.viewportSize(), hasTouch: tap, isMobile: tap });
					try {
						const view = await reader.newPage();
						await signInOnDevice(view, readerEmail);
						await view.goto('/#/documents');
						const row = view.getByRole('list', { name: 'Dateien' }).getByText('Termin.txt', { exact: true });
						await expect(row).toBeVisible({ timeout: 15000 });
						await expect(view.getByRole('button', { name: /Hochladen|Papierkorb/ })).toHaveCount(0);
						if (tap) await row.tap();
						else await row.dblclick();
						const details = view.getByRole('dialog', { name: 'Termin.txt', exact: true });
						await expect(details).toContainText('Dienstag 10 Uhr');
						await expect(details.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
						await details.getByRole('button', { name: 'Versionen' }).click();
						const history = view.getByRole('dialog', { name: 'Versionen', exact: true });
						await expect(history.getByRole('listitem')).toHaveCount(3);
						await expect(history.getByLabel('Neue Version hochladen')).toHaveCount(0);
						await expect(history.getByRole('button', { name: 'Wiederherstellen' })).toHaveCount(0);
					} finally {
						await reader.close();
					}
				},
			);
		});
	}
}
