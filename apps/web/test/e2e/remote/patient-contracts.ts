import { api, apiUrl } from '../remote-http.ts';
import { signInOnDevice, password } from '../remote-access.ts';
import { acceptInvitation } from '../remote-sync.ts';
import { contractTextDocument } from '@clinks/domain/contracts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { practiceInvitation, physiotherapyTenant } from './practice.ts';
import { test } from './devices.ts';
import { saveContact } from './contact-form.ts';
import { partyOps } from './contact-rows.ts';

export function patientContractsTests() {
	test(
		'loads contracts automatically after a newly created patient reaches the server',
		{ tag: ['@physio', '@contracts', '@sync'] },
		async ({ page }) => {
			const email = `patient-sync-${newId()}@example.ch`;
			await acceptInvitation(page, await practiceInvitation(email, 'Praxis Synchronisation'), password);
			await page.goto('/#/physio');
			await page.getByRole('button', { name: 'Neue:r Patient:in' }).click();

			// The chart opens from local data while the API still has no patient.
			const uploadStarted = Promise.withResolvers<void>();
			const release = Promise.withResolvers<void>();
			await page.route('**/sync/write', async (route) => {
				const { ops } = route.request().postDataJSON() as { ops: { table: string }[] };
				if (ops.some((op) => op.table === 'parties')) {
					uploadStarted.resolve();
					await release.promise;
				}
				await route.continue();
			});
			const section = page.locator('[id="section-patient.contracts"]');
			const firstLoad = page.waitForResponse(
				(response) =>
					response.request().method() === 'GET' &&
					new URL(response.url()).pathname.endsWith('/contracts') &&
					new URL(response.url()).searchParams.has('partyId'),
			);
			try {
				await saveContact(page, 'Livia', 'Vertragstest');
				await uploadStarted.promise;
				expect((await firstLoad).status()).toBe(404);
				await expect(section.getByRole('button', { name: 'Vertrag erstellen' })).toBeDisabled();
				await expect(section.locator('[aria-busy="true"]:visible')).toBeVisible();
				await expect(section.getByRole('button', { name: 'Erneut versuchen' })).toHaveCount(0);
			} finally {
				release.resolve();
			}
			await expect(section.getByText('Für diese Person sind noch keine Verträge erfasst.')).toBeVisible({
				timeout: 20_000,
			});
			await expect(section.getByRole('button', { name: 'Vertrag erstellen' })).toBeEnabled();
		},
	);

	test(
		'a patient signs the issued text on a separate device and the practice retrieves the archived PDF',
		{ tag: ['@physio', '@contracts', '@documents'] },
		async ({ page, request }) => {
			test.setTimeout(120_000);
			const email = `physio-sign-${Date.now()}@example.ch`;
			const tenant = await physiotherapyTenant(email, 'Praxis am See');
			const id = newId<string>();
			await api('POST', '/sync/write', {
				token: tenant,
				body: {
					ops: [
						...partyOps(id, { firstName: 'Andrea', lastName: 'Beispiel' }),
						{ op: 'PUT', table: 'party_roles', id: newId<string>(), data: { party_id: id, role: 'patient' } },
					],
				},
			});
			const template = await api<{ id: string }>('POST', '/contracts/templates', {
				token: tenant,
				body: { title: 'Therapievertrag', scope: 'physio', kind: 'editor', requestId: newId<string>() },
			});
			await api('POST', '/contracts/templates/' + template.id + '/versions', {
				token: tenant,
				body: {
					requestId: newId<string>(),
					documentJson: contractTextDocument(
						[
							'Ich vereinbare die beschriebenen Leistungen.',
							...Array.from({ length: 55 }, (_, i) => `Testabschnitt ${i + 1}`),
						].join('\n'),
					),
					signerRoles: [{ key: 'patient', label: 'Patient:in', kind: 'external', order: 1, required: true }],
					fields: [
						{ id: 'signature', label: 'Unterschrift', type: 'signature', roleKey: 'patient', required: true },
						{ id: 'place', label: 'Ort', type: 'place', roleKey: 'patient', required: true },
					],
				},
			});
			const contract = await api<{ id: string; links: { url: string }[] }>('POST', '/contracts', {
				token: tenant,
				body: {
					requestId: newId<string>(),
					templateId: template.id,
					partyId: id,
					delivery: 'link',
					signers: [{ roleKey: 'patient', signerName: 'Andrea Beispiel', partyId: id }],
				},
			});
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto(contract.links[0].url);
			await expect(page.getByRole('heading', { name: 'Therapievertrag' })).toBeVisible();
			await expect(page.getByText('Ich vereinbare die beschriebenen Leistungen.')).toBeVisible();
			await expect(page).toHaveURL(/#\/contract-sign\//);
			await page.getByRole('button', { name: 'Unterschrift', exact: true }).click();
			const modal = page.getByRole('dialog', { name: 'Unterschrift', exact: true });
			const pad = modal.locator('canvas');
			const box = (await pad.boundingBox())!;
			const touch = await page.context().newCDPSession(page);
			await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
			for (const [type, x, y] of [
				['touchStart', 10, 15],
				['touchMove', 28, 38],
				['touchMove', 59, 12],
			] as const)
				await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: box.x + x, y: box.y + y }] });
			await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
			await touch.detach();
			await modal.getByRole('button', { name: 'Unterschrift übernehmen' }).click();
			await page.getByLabel('Ort', { exact: true }).fill('Winterthur');
			await page.getByRole('checkbox').check();
			const path = '**/public/contracts/sign/*/submit';
			let original: unknown;
			await page.route(
				path,
				async (route) => {
					const accepted = await route.fetch();
					expect(accepted.status()).toBe(200);
					original = await accepted.json();
					await route.abort('failed');
				},
				{ times: 1 },
			);
			await page.getByRole('button', { name: 'Verbindlich unterschreiben' }).click();
			await expect(page.getByLabel('Ort', { exact: true })).toBeDisabled();
			const receipt = page.waitForResponse(path);
			await page.getByRole('button', { name: 'Erneut versuchen' }).click();
			expect(await (await receipt).json()).toEqual(original);
			await expect(page.getByRole('heading', { name: 'Vertrag abgeschlossen' })).toBeVisible();
			await page.reload();
			await expect(page.getByRole('button', { name: 'Unterschriebenes PDF herunterladen' })).toBeVisible();
			const pdf = await request.get(apiUrl + '/contracts/' + contract.id + '/pdf', {
				headers: { Authorization: 'Bearer ' + tenant, 'X-Clinks-Client': 'web' },
			});
			expect(pdf.status()).toBe(200);
			expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

			await signInOnDevice(page, email);
			// Opening the patient's file is reported to the access log.
			const reported = page.waitForResponse((r) => r.url().endsWith('/parties/opened') && r.status() === 200);
			await page.goto('/#/physio/' + id);
			expect(await (await reported).json()).toEqual({ recorded: 1 });
			let downloads = 0;
			page.on('download', () => downloads++);
			const preview = page.getByRole('button', { name: 'PDF-Vorschau', exact: true });
			// A signed row must leave its title and status readable alongside both PDF actions, even in a narrow file.
			const summary = page.getByRole('button', { name: /^Therapievertrag/ });
			for (const width of [320, 390, 1440]) {
				await page.setViewportSize({ width, height: width <= 390 ? 844 : 900 });
				await expect(summary).toBeVisible();
				await expect
					.poll(() =>
						summary.evaluate((button) => {
							const row = button.closest('li');
							if (!row || button.scrollWidth > button.clientWidth + 1) return false;
							const title = button.getBoundingClientRect();
							const actions = [...row.querySelectorAll('button')].filter((action) => action !== button);
							return (
								actions.length === 2 &&
								actions.every((action) => {
									const box = action.getBoundingClientRect();
									return (
										box.right <= innerWidth && box.left >= 0 && (box.top >= title.bottom || box.left >= title.right)
									);
								})
							);
						}),
					)
					.toBe(true);
				await preview.click();
				const dialog = page.getByRole('dialog', { name: 'Therapievertrag' });
				await expect(dialog.getByRole('figure', { name: /Seite 1 von/ })).toBeVisible();
				await expect(dialog.locator('.sr-only').filter({ hasText: 'Testabschnitt 1' })).toBeAttached();
				const canvas = dialog.locator('canvas');
				expect(
					await canvas.evaluate(
						(node) =>
							node instanceof HTMLCanvasElement &&
							node
								.getContext('2d')!
								.getImageData(0, 0, node.width, node.height)
								.data.some((v, i) => i % 4 === 0 && v < 120),
					),
				).toBeTruthy();
				expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBeTruthy();
				await page.screenshot({ path: test.info().outputPath('signed-preview-' + width + '.png') });
				const zoom = dialog.getByRole('button', { name: 'Vergrösserte Ansicht' });
				await zoom.click();
				expect(await dialog.getByRole('figure').evaluate((el) => el.scrollWidth > el.clientWidth * 2)).toBeTruthy();
				await zoom.click();
				const next = dialog.getByRole('button', { name: 'Nächste Seite' });
				await next.click();
				await expect(dialog.locator('.sr-only').filter({ hasText: 'Winterthur' })).toBeAttached();
				await page.keyboard.press('Escape');
				await expect(dialog).toBeHidden();
				await expect(preview).toBeFocused();
			}
			expect(downloads).toBe(0);
			const saved = page.waitForEvent('download');
			await page.getByRole('button', { name: 'Signiertes PDF herunterladen' }).click();
			expect((await saved).suggestedFilename()).toBe(contract.id + '.pdf');
		},
	);
}
