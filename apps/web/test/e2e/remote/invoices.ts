import { api, mailFor } from '../remote-http.ts';
import { signInOnDevice } from '../remote-access.ts';
import { readFileSync } from 'node:fs';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { physiotherapyTenant } from './practice.ts';
import { test } from './devices.ts';
import { partyOps } from './contact-rows.ts';

export function invoicesTests() {
	test(
		'sends an invoice as a secure link the recipient opens, and books its payment from a camt.054',
		{ tag: ['@finance', '@mail'] },
		async ({ browser, page: office }) => {
			test.setTimeout(180_000);
			const email = `rechnung-${Date.now()}@example.ch`;
			const recipient = `patient-${Date.now()}@example.ch`;
			const token = await physiotherapyTenant(email, 'Physio Versand');
			await api('POST', '/tenant/settings', { token, body: { iban: 'CH93 0076 2011 6238 5295 7' } });
			const [partyId, invoiceId] = [newId<string>(), newId<string>()];
			await api('POST', '/sync/write', {
				token,
				body: {
					ops: [
						...partyOps(partyId, {
							firstName: 'Paula',
							lastName: 'Patientin',
							email: recipient,
							address: { street: 'Seeweg', houseNumber: '5', zip: '3250', city: 'Lyss' },
						}),
						{
							op: 'PUT',
							table: 'invoices',
							id: invoiceId,
							data: {
								number: '',
								kind: 'invoice',
								party_id: partyId,
								issue_date: '2026-11-20',
								due_date: '2026-12-20',
								status: 'open',
								lines: JSON.stringify([{ description: 'Physiotherapie', quantity: 1, unitPrice: 12000, vatRate: 0 }]),
								payments: '[]',
								notes: '',
								appointment_ids: '[]',
								service_from: '2026-11-02',
								service_to: '2026-11-20',
							},
						},
					],
				},
			});

			// The workspace sends it from the invoice page; Physio picks the secure link.
			await signInOnDevice(office, email);
			await office.goto(`/#/finance/invoices/${invoiceId}`);
			await expect(office.getByText('PDF/A archiviert')).toBeVisible({ timeout: 20_000 });
			const number = (await office.getByRole('heading', { level: 1 }).innerText()).replace('Rechnung ', '');
			await office.getByRole('button', { name: 'Senden', exact: true }).click();
			const dialog = office.getByRole('dialog');
			await expect(dialog.getByRole('radio', { name: /Sicherer Link/ })).toBeChecked();
			await dialog.getByRole('button', { name: 'Senden' }).click();
			await expect(office.getByText(`Rechnung ${number} an ${recipient} gesendet`)).toBeVisible();

			// The recipient: the mail names no amount; the link opens with the postcode only.
			const mail = await mailFor(recipient, new RegExp(`Rechnung ${number} von Physio Versand`));
			expect(mail).not.toMatch(/120|Physiotherapie/);
			// It went through the outbox: the send log knows it was handed over.
			await expect
				.poll(
					async () =>
						(await api<{ delivery: string }[]>('GET', `/finance/invoices/${invoiceId}/sends`, { token }))[0]?.delivery,
				)
				.toBe('sent');
			const link = /(\/#\/invoice-link\/[A-Za-z0-9_%-]+)/.exec(mail)![1];
			await test.step('The recipient downloads the archived invoice', async () => {
				const guest = await browser.newPage();
				try {
					await guest.goto(link);
					await expect(guest.getByRole('heading', { level: 1, name: `Rechnung ${number}` })).toBeVisible();
					await guest.getByLabel('Postleitzahl').fill('3251');
					await guest.getByRole('button', { name: 'PDF herunterladen' }).click();
					await expect(guest.getByText('Die Postleitzahl stimmt nicht.')).toBeVisible();
					await guest.getByLabel('Postleitzahl').fill('3250');
					const preview = guest.getByRole('button', { name: 'Vorschau', exact: true });
					await preview.press('Enter');
					await expect(guest.getByRole('dialog').locator('canvas')).toBeVisible();
					await guest.keyboard.press('Escape');
					await expect(preview).toBeFocused();
					const download = guest.waitForEvent('download');
					await guest.getByRole('button', { name: 'PDF herunterladen' }).click();
					expect((await download).suggestedFilename()).toBe(`Rechnung ${number}.pdf`);
				} finally {
					await guest.close();
				}
			});

			// The bank file books the payment by its Creditor Reference.
			const { creditorReference } = await import('@clinks/domain/qr-bill');
			const fixture = readFileSync(
				new URL('../../../../../packages/domain/test/fixtures/camt054.xml', import.meta.url),
				'utf8',
			);
			const content = fixture
				.replace('RF61 2026 0043', creditorReference(number))
				.replaceAll('>50.00<', '>120.00<')
				.replaceAll('ZV20261205', `ZV${Date.now()}`);
			await office.getByRole('main').getByRole('link', { name: 'Finanzen', exact: true }).click();
			const finance = office.getByRole('navigation', { name: 'Finanzen', exact: true });
			await finance.getByRole('link', { name: 'Zahlungseingang' }).click();
			await expect(office.getByRole('heading', { name: 'Bankdatei importieren' })).toBeVisible();
			await office
				.getByLabel('Datei wählen')
				.setInputFiles({ name: 'camt054.xml', mimeType: 'application/xml', buffer: Buffer.from(content) });
			await expect(office.getByText(/camt054\.xml: 3 Gutschriften, 1 verbucht/)).toBeVisible();
			await finance.getByRole('link', { name: 'Rechnungen' }).click();
			// The payment and the delivery history load independently. A temporary history outage must offer a retry.
			const sendsPath = '/finance/invoices/' + invoiceId + '/sends';
			await office.route('**' + sendsPath, (route) => route.fulfill({ status: 503 }), { times: 1 });
			await office.getByRole('link', { name: number, exact: true }).click();
			const retry = office.getByRole('alert').getByRole('button', { name: 'Erneut versuchen' });
			await expect(retry).toBeVisible();
			const log = office.waitForResponse((response) => new URL(response.url()).pathname.endsWith(sendsPath));
			await retry.click();
			const response = await log;
			expect(response.status()).toBe(200);
			expect(await response.json()).toEqual(
				expect.arrayContaining([expect.objectContaining({ openedAt: expect.any(String), openCount: 2 })]),
			);
			await expect(office.getByText('Bezahlt', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
			await expect(office.getByText(/^Geöffnet am /)).toBeVisible();
		},
	);
}
