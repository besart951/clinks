import { expect, test } from '@playwright/test';
import { selectNewsletterAddress, signIn, switchAccount } from '../helpers.ts';

export function newsletterTests() {
	test(
		'a seven-day newsletter link cannot create a contact after expiry',
		{ tag: ['@mail', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/mail');
			await page.getByRole('button', { name: 'Anmeldeformular erstellen' }).click();
			const dialog = page.getByRole('dialog', { name: 'Anmeldeformular' });
			await dialog.getByRole('button', { name: 'Speichern' }).click();
			await expect(dialog).toBeHidden();
			const url = await page.locator('a[href*="/newsletter/"]').first().getAttribute('href');
			await page.goto(url!);
			await page.getByLabel('Vorname').fill('Melanie');
			await page.getByLabel('Nachname').fill('Musterablauf');
			await page.getByRole('textbox', { name: 'E-Mail' }).fill('ablauf-newsletter@example.invalid');
			await page.getByRole('checkbox').check();
			await page.getByRole('button', { name: 'Anmelden' }).click();
			const confirm = page.getByRole('link', { name: /Bestätigungslink öffnen/ });
			await expect(confirm).toBeVisible();
			const now = await page.evaluate(() => Date.now());
			await page.clock.setFixedTime(new Date(now + 7 * 86_400_000));
			await page.setViewportSize({ width: 320, height: 780 });
			await confirm.click();
			await expect(page.getByRole('heading', { name: 'Bestätigungslink nicht mehr gültig' })).toBeVisible();
			await expect(page.getByText(/über das Formular erneut an/)).toBeVisible();
			await expect(page.getByRole('main')).not.toContainText('ablauf-newsletter');
			await page
				.getByRole('button', { name: /^Sprachen/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: 'English' }).click();
			await expect(page.getByRole('status')).toContainText('This link has expired or was used already.');
			await page
				.getByRole('button', { name: /^Languages/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
			await expect(page.getByRole('status')).toContainText('Dieser Link ist abgelaufen');
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.goto('/#/contacts');
			await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Musterablauf');
			await expect(page.getByRole('link', { name: 'Melanie Musterablauf' })).toHaveCount(0);
			await page.goto('/#/unsubscribe/unknown');
			await expect(page.getByRole('alert')).toContainText('Abmeldelink nicht verfügbar');
			await expect(page.getByRole('alert')).toContainText('neuesten Newsletter');
			await expect(page.getByRole('button', { name: 'Abmelden', exact: true })).toHaveCount(0);
			await page.goto('/#/newsletter/unknown');
			await expect(page.getByRole('alert')).toContainText('Dieses Anmeldeformular gibt es nicht mehr.');
			await page
				.getByRole('button', { name: /^Sprachen/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: 'English' }).click();
			await expect(page.getByRole('alert')).toContainText('This sign-up form no longer exists.');
		},
	);

	test(
		'signs up for the newsletter with double opt-in, sends a campaign with a second approver and unsubscribes',
		{ tag: ['@mail', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings/mail');
			await page.getByRole('button', { name: 'Anmeldeformular erstellen' }).click();
			const dialog = page.getByRole('dialog', { name: 'Anmeldeformular' });
			await dialog.getByRole('button', { name: 'Speichern' }).click();
			await expect(dialog).toBeHidden();
			await expect(page.getByRole('img', { name: 'QR-Code für «Unser Newsletter»' })).toBeVisible();
			const link = await page.getByRole('link', { name: /#\/newsletter\// }).getAttribute('href');

			// The public page: nothing happens without the consent box, then the confirmation link (shown in the demo).
			await page.goto(link!);
			await expect(page.getByRole('heading', { name: 'Unser Newsletter' })).toBeVisible();
			await page.getByLabel('Vorname').fill('Mia');
			await page.getByLabel('Nachname').fill('Sommer');
			const email = 'mia.sommer.therapiedokumentation@regionale-gesundheitsorganisation.example';
			await page.getByRole('textbox', { name: 'E-Mail' }).fill(email);
			await page.getByRole('button', { name: 'Anmelden' }).click();
			await expect(page.getByText('Bitte bestätigen Sie die Einwilligung.')).toBeVisible();
			await page
				.getByRole('button', { name: /^Sprachen/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: 'English' }).click();
			await expect(page.getByRole('checkbox')).toHaveAccessibleDescription('Please confirm your consent.');
			await expect(page.getByRole('textbox', { name: 'E-mail', exact: true })).toHaveValue(email);
			await page
				.getByRole('button', { name: /^Languages/ })
				.first()
				.click();
			await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
			await expect(page.getByRole('checkbox')).toHaveAccessibleDescription('Bitte bestätigen Sie die Einwilligung.');
			await page.getByRole('checkbox').press('Space');
			await expect(page.getByText('Bitte bestätigen Sie die Einwilligung.')).toHaveCount(0);
			await page.getByRole('button', { name: 'Anmelden' }).click();
			await expect(page.getByRole('heading', { name: 'Bitte bestätigen Sie die Mail' })).toBeVisible();
			const previousSize = page.viewportSize()!;
			await page.setViewportSize({ width: 320, height: 800 });
			const completeAddressFits = await page.getByText(email, { exact: false }).evaluate((description) => {
				const text = document.createRange();
				text.selectNodeContents(description);
				const card = description.closest('[data-slot="card"]')!.getBoundingClientRect();
				return [...text.getClientRects()].every((line) => line.left >= card.left && line.right <= card.right);
			});
			expect(completeAddressFits).toBe(true);
			await page.setViewportSize(previousSize);
			await page.getByRole('link', { name: /Bestätigungslink öffnen/ }).click();
			await expect(page.getByText(/Danke! Sie erhalten ab jetzt den Newsletter von Stille Physio/)).toBeVisible();

			await expect(page.getByRole('heading', { name: 'Anmeldung bestätigt' })).toBeVisible();
			await page.reload();
			await expect(page.getByRole('heading', { name: 'Bestätigungslink nicht mehr gültig' })).toBeVisible();
			await expect(page.getByText(/ist nichts weiter nötig/)).toBeVisible();
			await page.goto('/#/contacts');
			await page.getByRole('searchbox', { name: 'Name, E-Mail, Telefon, Ort …' }).fill('Mia Sommer');
			await page.getByRole('link', { name: 'Mia Sommer' }).first().click();
			const card = page
				.getByRole('region', { name: 'Newsletter' })
				.or(page.locator('section').filter({ hasText: /^Newsletter/ }));
			await expect(card.getByText('Angemeldet').first()).toBeVisible();
			await expect(card.getByText(/Anmeldeformular \(bestätigt\)/)).toBeVisible();

			await selectNewsletterAddress(page, email, 'mia.sommer.work@example.ch');

			// A campaign to the «Newsletter» tag: its sender may not approve it alone.
			await page.goto('/#/mail/campaigns');
			await page.getByText('Rückenkurs Frühling').first().click();
			await expect(page.getByTestId('health-notice')).toBeVisible();
			await page.getByRole('button', { name: 'Zur Prüfung einreichen' }).click();
			await expect(page.getByText('Wartet auf Freigabe')).toBeVisible();
			await page.getByRole('button', { name: 'Freigeben' }).click();
			await expect(page.getByText('Eine zweite Person muss die Kampagne freigeben.')).toBeVisible();
			const campaignUrl = page.url();

			await switchAccount(page, 'nicole.weber@stille.ch');
			await page.goto(campaignUrl);
			await page.getByRole('button', { name: 'Freigeben' }).click();
			await expect(page.getByText('Kampagne freigegeben')).toBeVisible();
			await page.getByRole('tab', { name: /Prüfung/ }).click();
			const sendNow = page.getByRole('button', { name: /^Jetzt an \d+ senden$/ });
			const count = Number(/\d+/.exec((await sendNow.innerText()) ?? '')![0]);
			expect(count).toBeGreaterThan(0);
			await sendNow.click();
			await expect(page.getByText('Kampagne geht jetzt raus')).toBeVisible();
			await page.getByRole('tab', { name: 'Ergebnisse' }).click();
			await expect(page.getByText('CLinks zählt keine Öffnungen und Klicks', { exact: false })).toBeVisible();

			// The recipient's unsubscribe page: opening it changes nothing, the button does.
			await page.getByRole('link', { name: /Abmeldeseite ansehen/ }).click();
			await expect(page.getByRole('heading', { name: 'Newsletter von Stille Physio abbestellen' })).toBeVisible();
			await page.getByRole('button', { name: 'Abmelden' }).click();
			await expect(page.getByRole('heading', { name: 'Sie sind abgemeldet' })).toBeVisible();
			await page.getByLabel(/Möchten Sie uns sagen, warum/).fill('Zu viele Mails');
			await page.getByRole('button', { name: 'Senden' }).click();
			await expect(page.getByText('Danke für Ihre Rückmeldung.')).toBeVisible();
			await page.reload();
			await expect(page.getByRole('heading', { name: 'Sie sind abgemeldet' })).toBeVisible();
			await expect(page.getByRole('button', { name: 'Abmelden', exact: true })).toHaveCount(0);
		},
	);
}
