import { physiotherapyTenant } from './practice.ts';
import { signInOnDevice, signUpAndOnboard } from '../remote-access.ts';
import { openSidebar } from '../remote-sync.ts';
import { readFileSync } from 'node:fs';
import { newId } from '@clinks/domain/ids';
import { expect, type Page } from '@playwright/test';
import { addContactField } from '../helpers.ts';
import { test } from './devices.ts';
import { openDirectory } from './navigation.ts';
import { openNewContact, saveContact } from './contact-form.ts';

/** Saving opens a page this device has not visited: its code must come from the service worker, not the network. */
async function storedForOffline(page: Page) {
	const controlled = () => page.evaluate(() => navigator.serviceWorker.controller !== null);
	await expect.poll(controlled, { timeout: 30_000 }).toBe(true);
}

export function offlineTests() {
	test(
		'syncs a new patient with a role-specific label in one offline transaction',
		{ tag: ['@contacts', '@sync', '@physio'] },
		async ({ page, openDevice, context }) => {
			test.slow();
			const email = `labels-${newId()}@example.ch`;
			await physiotherapyTenant(email, 'Physio Etiketten');
			await signInOnDevice(page, email);
			await page.goto('/#/contacts');
			await openNewContact(page);
			await addContactField(page, 'Rollen');
			await page.getByRole('switch', { name: /Patient/ }).click();
			await addContactField(page, 'Merkmale');
			await page.getByRole('combobox', { name: 'Zuweisung durch' }).click();
			await page.getByRole('option', { name: 'Spital' }).click();

			await storedForOffline(page);
			await context.setOffline(true);
			await saveContact(page, 'Lena', 'Neuhaus');
			const label = page.getByText('Spital', { exact: true });
			await expect(label).toBeVisible();
			const upload = page.waitForResponse(
				(response) =>
					response.url().endsWith('/sync/write') && response.request().postData()?.includes('Neuhaus') === true,
			);
			await context.setOffline(false);
			const response = await upload;
			expect(response.status()).toBe(200);
			const { ops } = response.request().postDataJSON() as { ops: { table: string; op: string }[] };
			expect(
				ops
					.filter((op) => ['parties', 'party_people', 'party_roles'].includes(op.table))
					.map((op) => op.op + ' ' + op.table),
			).toEqual(['PUT parties', 'PUT party_people', 'PUT party_roles', 'PATCH parties']);
			const other = await openDevice(email);
			await other.goto('/#/contacts');
			await test.step('receives the contact on a second device', async () => {
				const row = other.getByRole('link', { name: 'Lena Neuhaus' });
				await expect(row).toBeVisible({ timeout: 20_000 });
				await row.click();
			});
			await test.step('opens the synced record with the correct patient label', async () => {
				await expect(other.getByRole('heading', { level: 1, name: 'Lena Neuhaus' })).toBeVisible({ timeout: 15_000 });
				await expect(other.locator('[id="section-contact.labels"]').getByText('Spital', { exact: true })).toBeVisible();
			});
		},
	);

	test(
		'syncs contacts between devices, also after working offline',
		{ tag: ['@contacts', '@sync', '@smoke'] },
		async ({ page, openDevice, context }) => {
			const email = `sync-${Date.now()}@example.ch`;
			await signUpAndOnboard(page, email, 'Sync Praxis');

			await openDirectory(page, 'Kontakte');
			// The practice owner's employee contact is created by the API and arrives with the first sync.
			await expect(page.getByRole('main').getByRole('link', { name: 'Erika Ende' })).toBeVisible({ timeout: 15_000 });

			await openNewContact(page);
			await expect(page.getByLabel('Telefon', { exact: true })).toHaveCount(0);
			await addContactField(page, 'Telefon');
			await page.getByLabel('Telefon', { exact: true }).fill('+41315550123');
			await addContactField(page, 'Rollen');
			await page.getByRole('switch', { name: 'Zuweiser:in' }).click();
			await saveContact(page, 'Lea', 'Synchron');
			const laptop = await openDevice(email);
			await openDirectory(laptop, 'Kontakte');
			await laptop.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Synchron');
			await expect(laptop.getByRole('link', { name: 'Lea Synchron' })).toBeVisible({ timeout: 15_000 });

			await test.step('persists a referrer facet after upload and reload on the second device', async () => {
				const section = page.locator('[id="section-contact.referrer"]');
				await section.getByRole('button', { name: 'Feld hinzufügen' }).click();
				await page.getByRole('menuitem', { name: 'ZSR-Nummer', exact: true }).click();
				const zsr = section.getByLabel('ZSR-Nummer', { exact: true });
				await zsr.fill('B123456');
				const saved = page.waitForResponse(
					(r) =>
						r.url().endsWith('/sync/write') &&
						r.status() === 200 &&
						r.request().postData()?.includes('B123456') === true,
				);
				await zsr.press('Enter');
				await saved;
				await laptop.getByRole('link', { name: 'Lea Synchron' }).click();
				const persisted = laptop.locator('[id="section-contact.referrer"]').getByText('B123456', { exact: true });
				await expect(persisted).toBeVisible({ timeout: 20000 });
				await laptop.reload();
				await expect(persisted).toBeVisible();
			});

			// A previously loaded PWA can restart offline with its pending SQLite transaction.
			await page.getByRole('main').getByRole('link', { name: 'Kontakte', exact: true }).click();
			await openNewContact(page);
			await storedForOffline(page);
			await context.setOffline(true);
			await saveContact(page, 'Otto', 'Offline');
			// The party and its profile wait for upload. On phones the status lives in the drawer.
			await openSidebar(page);
			await expect(page.getByRole('status', { name: /Sync/ })).toContainText('2 Änderungen warten auf den Upload');
			await page.reload();
			await expect(page.getByRole('heading', { level: 1, name: 'Otto Offline' })).toBeVisible();
			await context.setOffline(false);
			await laptop.goto('/#/contacts');
			await laptop.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Offline');
			await expect(laptop.getByRole('link', { name: 'Otto Offline' })).toBeVisible({ timeout: 30_000 });
		},
	);

	test(
		'syncs a document uploaded offline to another device',
		{ tag: ['@documents', '@sync', '@smoke'] },
		async ({ page, openDevice, context }) => {
			const email = `documents-${Date.now()}@example.ch`;
			await signUpAndOnboard(page, email, 'Dokumente Praxis');
			const laptop = await openDevice(email);
			await Promise.all([openDirectory(page, 'Dokumente'), openDirectory(laptop, 'Dokumente')]);
			const file = page.locator('input[type=file]');
			await expect(file).toBeAttached();
			await context.setOffline(true);
			const original = 'Termin bestätigt';
			await file.setInputFiles({
				name: 'Besuchsbericht.txt',
				mimeType: 'text/plain',
				buffer: Buffer.from(original),
			});
			await expect(page.getByText('Besuchsbericht.txt', { exact: true })).toBeVisible();
			await expect(laptop.getByText('Besuchsbericht.txt', { exact: true })).toHaveCount(0);
			await context.setOffline(false);
			const row = laptop.getByRole('listitem').filter({ hasText: 'Besuchsbericht.txt' });
			const dialog = laptop.getByRole('dialog');
			// Only the first upload needs to reach this device. Reopen after each commit without waiting for sync.
			await expect(row).toBeVisible({ timeout: 30000 });
			async function openVersion(content: string) {
				await row.getByText('Besuchsbericht.txt', { exact: true }).dblclick();
				await expect(dialog.getByText(content, { exact: true })).toBeVisible();
			}
			await openVersion(original);
			if (process.env.TEST_VERSIONED_FILES) {
				await laptop.keyboard.press('Escape');
				await row.click({ button: 'right' });
				await laptop.getByRole('menuitem', { name: 'Versionen' }).click();
				const revision = 'Zweite Version';
				await laptop
					.getByLabel('Neue Version hochladen')
					.setInputFiles({ name: 'revision.txt', mimeType: 'text/plain', buffer: Buffer.from(revision) });
				await expect(dialog.getByRole('listitem')).toHaveCount(2);
				await laptop.keyboard.press('Escape');
				await openVersion(revision);
				await dialog.getByRole('button', { name: 'Versionen' }).click();
				const restored = laptop.waitForResponse(
					(response) => response.url().endsWith('/commit') && response.request().method() === 'POST',
				);
				await dialog.getByRole('button', { name: 'Wiederherstellen' }).click();
				const { id } = (await (await restored).json()) as { id: string };
				await expect(dialog.getByRole('listitem')).toHaveCount(3);
				await laptop.keyboard.press('Escape');
				const preview = laptop.waitForRequest(
					(request) => request.method() === 'GET' && request.url().endsWith('/download'),
				);
				await openVersion(original);
				expect((await preview).url()).toContain('/versions/' + id + '/download');
				const download = laptop.waitForEvent('download');
				await dialog.getByRole('button', { name: 'Herunterladen' }).click();
				expect(readFileSync(await (await download).path(), 'utf8')).toBe(original);
			}
		},
	);

	test(
		'moves an existing local task to sync on the next sign-in',
		{ tag: ['@planner', '@sync'] },
		async ({ page, openDevice }) => {
			const email = `upgrade-${Date.now()}@example.ch`;
			await signUpAndOnboard(page, email, 'Migration Praxis');
			const storedTenant = await page.evaluate(
				() => JSON.parse(localStorage.getItem('clinks.workspace.session')!).tenantId,
			);
			expect(storedTenant).toMatch(/^[a-f0-9-]{36}$/);
			const title = 'Aufgabe aus Phase 3';
			await page.evaluate(
				({ id, title, tenantId }) => {
					const key = 'clinks.workspace.database.v2';
					const data = JSON.parse(localStorage.getItem(key) ?? '{"tasks":[]}');
					const now = new Date().toISOString();
					data.tasks.push({
						id,
						tenantId,
						title,
						description: '',
						revision: 1,
						createdAt: now,
						updatedAt: now,
						status: 'todo',
						priority: 'medium',
						assigneeIds: [],
						labels: [],
						order: 0,
						dueDate: null,
						checklist: [],
						partyId: null,
					});
					localStorage.setItem(key, JSON.stringify(data));
				},
				{ id: newId(), title, tenantId: storedTenant },
			);
			await page.reload();
			await expect
				.poll(() =>
					page.evaluate(
						(title) =>
							JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!).tasks.some(
								(row: { title: string }) => row.title === title,
							),
						title,
					),
				)
				.toBe(false);
			const laptop = await openDevice(email);
			await laptop.goto('/#/planner');
			await expect(laptop.getByText(title, { exact: true })).toBeVisible({ timeout: 15_000 });
		},
	);
}
