import { mailFor, mailpit } from '../remote-http.ts';
import { signUpAndOnboard } from '../remote-access.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { selectNewsletterAddress } from '../helpers.ts';
import { test } from './devices.ts';

export function newsletterTests() {
	test(
		'signs a reader up with double opt-in, sends them a campaign and lets their mail app unsubscribe them',
		{ tag: ['@mail', '@contacts'] },
		async ({ page, openDevice }) => {
			test.setTimeout(180_000);
			const owner = `newsletter-${newId()}@example.ch`;
			const reader = `leserin-${newId()}@example.org`;
			await signUpAndOnboard(page, owner, 'Praxis Rundbrief');
			// The sign-up form gives the label «Newsletter», which the campaign then picks as its audience.
			await page.goto('/#/settings/labels');
			const tags = page.getByRole('region', { name: 'Etiketten', exact: true });
			const uploaded = page.waitForResponse(
				(response) =>
					response.request().method() === 'POST' &&
					new URL(response.url()).pathname.endsWith('/sync/write') &&
					response.status() === 200,
			);
			await tags.getByRole('textbox', { name: 'Neuer Wert in «Etiketten»' }).fill('Newsletter');
			await tags.getByRole('button', { name: 'Hinzufügen' }).click();
			await expect(tags.getByRole('listitem').filter({ hasText: 'Newsletter' })).toHaveCount(1);
			await uploaded;
			await test.step('A cold link opens mail settings only after its workspace is selected', async () => {
				await page.goto('about:blank');
				const release = Promise.withResolvers<void>();
				await page.route(
					'**/me/tenant',
					async (route) => {
						await release.promise;
						await route.continue();
					},
					{ times: 1 },
				);
				const selecting = page.waitForRequest(
					(request) => request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/me/tenant'),
				);
				try {
					await page.goto('/#/settings/mail', { waitUntil: 'domcontentloaded' });
					await selecting;
					await expect(page.getByRole('heading', { name: 'E-Mail', exact: true })).toHaveCount(0);
				} finally {
					release.resolve();
				}
				await expect(page.getByRole('button', { name: 'Anmeldeformular erstellen' })).toBeVisible();
			});
			await page.getByRole('button', { name: 'Anmeldeformular erstellen' }).click();
			const formDialog = page.getByRole('dialog', { name: 'Anmeldeformular' });
			await formDialog.getByRole('checkbox', { name: 'Newsletter', exact: true }).check();
			await formDialog.getByRole('button', { name: 'Speichern' }).click();
			const form = await page.getByRole('link', { name: /#\/newsletter\// }).getAttribute('href');

			const visitor = await openDevice();
			await visitor.goto(form!);
			await visitor.getByLabel('Vorname').fill('Rita');
			await visitor.getByLabel('Nachname').fill('Leser');
			await visitor.getByRole('textbox', { name: 'E-Mail' }).fill(reader);
			await visitor.getByRole('checkbox').check();
			await visitor.getByRole('button', { name: 'Anmelden' }).click();
			await expect(visitor.getByRole('heading', { name: 'Bitte bestätigen Sie die Mail' })).toBeVisible();
			const optin = await mailFor(reader, /Bitte bestätigen Sie Ihre Anmeldung bei Praxis Rundbrief/);
			await visitor.goto(/(\/#\/newsletter\/confirm\/[A-Za-z0-9_%-]+)/.exec(optin)![1]);
			await expect(visitor.getByText(/Danke! Sie erhalten ab jetzt den Newsletter/)).toBeVisible();
			await visitor.reload();
			await expect(visitor.getByRole('heading', { name: 'Bestätigungslink nicht mehr gültig' })).toBeVisible();
			await expect(visitor.getByText(/ist nichts weiter nötig/)).toBeVisible();

			await page.goto('/#/contacts');
			await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Rita Leser');
			await page.getByRole('link', { name: 'Rita Leser' }).first().click();
			await selectNewsletterAddress(page, reader, `work-${reader}`);

			// Alone in the workspace, the owner approves their own campaign.
			await page.goto('/#/mail/campaigns');
			await page.getByRole('button', { name: 'Neue Kampagne' }).first().click();
			await expect(page).toHaveURL(/#\/mail\/campaigns\/[0-9a-f-]{36}/);
			await page.getByRole('checkbox', { name: /^Newsletter/ }).check();
			// Wait for the double-opt-in subscriber to sync before submitting the campaign for review.
			await expect(page.getByRole('tab', { name: /Empfänger.*1/ })).toBeVisible({ timeout: 15_000 });
			await page.getByLabel('Betreff').fill('Neuigkeiten für {vorname} aus der Praxis');
			// The step goes to the server once the edits are uploaded; the new status then syncs back.
			await page.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
			await expect(page.getByText('Zur Prüfung eingereicht')).toBeVisible({ timeout: 20_000 });
			await page.getByRole('button', { name: 'Freigeben' }).click();
			await expect(page.getByText('Kampagne freigegeben')).toBeVisible();
			await page.getByRole('tab', { name: /Prüfung/ }).click();
			await page.getByRole('button', { name: 'Jetzt an 1 senden' }).click();
			await expect(page.getByText('Kampagne geht jetzt raus')).toBeVisible();

			// The worker expands due campaigns every 30 seconds.
			let id: string | undefined;
			for (let attempt = 0; attempt < 120 && !id; attempt++) {
				const { messages } = (await (
					await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${reader}`)}`)
				).json()) as { messages: { ID: string; Subject: string }[] };
				id = messages.find((message) => message.Subject === 'Neuigkeiten für Rita aus der Praxis')?.ID;
				if (!id) await new Promise((resolve) => setTimeout(resolve, 500));
			}
			const headers = (await (await fetch(`${mailpit}/api/v1/message/${id}/headers`)).json()) as Record<
				string,
				string[]
			>;
			expect(headers['List-Unsubscribe-Post']).toEqual(['List-Unsubscribe=One-Click']);
			const oneClick = /^<(.+)>$/.exec(headers['List-Unsubscribe'][0])![1];
			// What a mail app does for «Abmelden» (RFC 8058).
			const response = await fetch(oneClick, {
				method: 'POST',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: 'List-Unsubscribe=One-Click',
			});
			expect(response.status).toBe(204);
			await visitor.goto(`/#/unsubscribe/${oneClick.split('/').at(-1)}`);
			await expect(visitor.getByRole('heading', { name: 'Sie sind abgemeldet' })).toBeVisible();
		},
	);
}
