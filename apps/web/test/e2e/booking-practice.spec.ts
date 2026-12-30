import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Practice management in the isolated browser demo.');
for (const [width, height] of [
	[320, 700],
	[390, 844],
	[1440, 900],
]) {
	test('practice configures booking at ' + width + 'px', { tag: ['@booking', '@settings'] }, async ({ page }) => {
		// Walks through all five tabs of the booking settings in one go.
		test.slow();
		await page.setViewportSize({ width, height });
		await signIn(page);
		await page.goto('/#/settings/booking');
		const btn = (name: string) => page.getByRole('button', { name, exact: true });
		// A stack can stay expanded under the pointer. Close each message like a keyboard user.
		const dismissMessages = async () => {
			const messages = page.locator('[data-sonner-toast]');
			const close = page
				.locator('[data-sonner-toast][data-removed="false"]')
				.getByRole('button', { name: 'Schliessen', exact: true });
			await expect(async () => {
				if (await close.count()) await close.first().press('Enter', { timeout: 1000 });
				await expect(messages).toHaveCount(0, { timeout: 500 });
			}).toPass({ timeout: 8000 });
		};
		await expect(page.getByLabel('Öffentlicher Kurzname')).toBeVisible();
		await page.getByLabel('Öffentlicher Kurzname').fill('praxis-test');
		await btn('Speichern').click();
		await expect(page.getByText('Gültiger Kurzname.')).toBeVisible();
		await expect(page.getByRole('link', { name: 'Vorschau öffnen' })).toHaveAttribute('href', /book\/praxis-test$/);
		await expect(page.getByText(/Patient:innen können Termine ab/)).toBeVisible();
		await dismissMessages();
		const sharing = page.locator('summary', { hasText: 'Teilen' });
		const embed = btn('Auf Website einbetten');
		await expect(embed).toHaveCount(0);
		await sharing.focus();
		await page.keyboard.press('Enter');
		const qr = page.getByRole('img', { name: 'QR-Code zur Online-Buchung' });
		await expect(qr).toBeVisible();
		await qr.evaluate((image: HTMLImageElement) => image.decode());
		for (const format of ['svg', 'png']) {
			const download = page.waitForEvent('download');
			await btn(format.toUpperCase()).click();
			const file = await download;
			expect(file.suggestedFilename()).toBe('booking-qr.' + format);
			const bytes = await readFile(await file.path());
			if (format === 'svg') expect(bytes.toString()).toContain('<path');
			else expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
		}
		const previousImage = await qr.getAttribute('src');
		await page.getByLabel('Öffentlicher Kurzname').fill('praxis-neu');
		await btn('Speichern').click();
		await expect(page.getByRole('link', { name: 'Vorschau öffnen' })).toHaveAttribute('href', /book\/praxis-neu$/);
		await dismissMessages();
		await expect(qr).toBeVisible();
		expect(await qr.getAttribute('src')).not.toBe(previousImage);
		await embed.click();
		const embedDialog = page.getByRole('dialog', { name: 'Auf Website einbetten' });
		await expect(embedDialog.locator('textarea')).toHaveValue(/praxis-neu/);
		await page.keyboard.press('Escape');
		await expect(embedDialog).toBeHidden();
		await sharing.click();
		await expect(embed).toHaveCount(0);
		const emails = page.getByLabel('Benachrichtigungsadressen');
		const phone = page.getByLabel('Öffentliche Praxistelefonnummer');
		const emailBox = await emails.evaluate((el) => {
			const { height, y } = el.parentElement!.getBoundingClientRect();
			return { height, y };
		});
		const telephone = (await phone.boundingBox())!;
		expect(telephone.height).toBe(emailBox.height);
		if (width === 1440) expect(Math.abs(telephone.y - emailBox.y)).toBeLessThanOrEqual(1);
		await emails.fill('empfang@praxis-test.ch');
		await emails.press('Enter');
		await expect(page.getByRole('button', { name: 'empfang@praxis-test.ch entfernen' })).toBeVisible();
		await page.getByRole('tab', { name: 'Wochenplan' }).click();
		const monday = page.getByRole('group', { name: 'Montag', exact: true });
		const before = await monday.getByLabel('Bis', { exact: true }).count();
		await monday.getByRole('button', { name: 'Block hinzufügen' }).click();
		const start = monday.getByLabel('Von', { exact: true }).last();
		const end = monday.getByLabel('Bis', { exact: true }).last();
		await start.fill('08:15');
		await end.fill('09:00');
		await expect(page.getByRole('alert')).toContainText('Zeitblöcke');
		await start.fill('19:00');
		await end.fill('20:00');
		await btn('Speichern').click();
		await expect(monday.getByLabel('Bis', { exact: true })).toHaveCount(before + 1);
		await expect(page.getByText(/Std\. \/ Woche$/)).toBeVisible();
		const saturday = page.getByRole('group', { name: 'Samstag', exact: true });
		await saturday.getByRole('switch', { name: 'Samstag verfügbar' }).click();
		await expect(saturday.getByLabel('Von', { exact: true })).toHaveValue('08:00');
		await monday.getByRole('button', { name: 'Montag übertragen' }).click();
		await page.getByRole('menuitem', { name: 'Auf alle Tage übertragen' }).click();
		await expect(saturday.getByLabel('Bis', { exact: true })).toHaveCount(before + 1);
		await expect(page.getByText('7 / 7 Tage')).toBeVisible();
		await page.getByRole('tab', { name: 'Buchungstypen' }).click();
		await btn('Buchungstyp erstellen').click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('Bezeichnung').fill('Sportphysio Zürich');
		await dialog.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByText('Sportphysio Zürich', { exact: true })).toBeVisible();
		await page.getByRole('tab', { name: 'Ferien und Ausnahmen' }).click();
		await btn('Ferien oder Ausnahme erfassen').click();
		await page.getByLabel('Startdatum').fill('2026-11-23');
		await page.getByLabel('Enddatum').fill('2026-11-27');
		await page.getByLabel('Bezeichnung der Ausnahme').fill('Praxis intern');
		await btn('Speichern').click();
		const warning = page.getByRole('dialog', { name: 'Bestehende Termine im Zeitraum' });
		await expect(warning.getByRole('link').first()).toBeVisible();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
		).toBe(true);
		const path = test.info().outputPath('booking-practice-' + width + '.png');
		await page.screenshot({ path });
		await test.info().attach('review-' + width, { path, contentType: 'image/png' });
		await warning.getByRole('button', { name: 'Trotz Terminen speichern' }).click();
		await expect(warning).toBeHidden();
		await dismissMessages();
		await page.getByText('Kantonsfeiertage', { exact: true }).click();
		await btn('Feiertage anzeigen').click();
		await dismissMessages();
		// The preview also contains New Year. Only a saved exception can be removed.
		const newYear = page
			.getByRole('listitem')
			.filter({ has: btn('Entfernen') })
			.getByText('Neujahr', { exact: true });
		await expect(newYear).toHaveCount(0);
		await btn('Kantonsfeiertage importieren').click();
		await expect(newYear).toBeVisible();
		await dismissMessages();
		await page.getByRole('tab', { name: /Freigabe-Inbox/ }).click();
		await expect(btn('Bestätigen')).toBeVisible();
		await btn('Bestätigen').click();
		await expect(page.getByText('Keine offenen Buchungsanfragen.')).toBeVisible();
		await dismissMessages();
		await page.getByRole('tab', { name: 'Buchungseinstellungen' }).click();
		await expect(page.getByLabel('Öffentlicher Kurzname')).toHaveValue('praxis-neu');
		await expect(btn('empfang@praxis-test.ch entfernen')).toBeVisible();
	});
}

test.describe('Booking notice on touch screens', () => {
	test.use({ hasTouch: true });

	test(
		'keeps the notice unit inside the field and returns focus on Escape',
		{ tag: ['@booking', '@settings', '@layout'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByText('Dunkel', { exact: true }).first().click();
			await page.setViewportSize({ width: 320, height: 700 });
			await page.goto('/#/settings/booking');
			const notice = page.getByLabel('Mindestvorlauf', { exact: true });
			const unit = page.getByLabel('Einheit des Mindestvorlaufs');
			await unit.scrollIntoViewIfNeeded();
			const contained = await unit.evaluate((trigger) => {
				const field = trigger.closest('[data-slot="input-group"]')?.getBoundingClientRect();
				if (!field) return false;
				const button = trigger.getBoundingClientRect();
				return button.top >= field.top && button.bottom <= field.bottom && button.right <= field.right;
			});
			expect(contained).toBe(true);
			await unit.tap();
			await page.getByRole('option', { name: 'Tage', exact: true }).tap();
			await expect(unit).toHaveText('Tage');
			await expect(notice).toHaveValue('4');
			await notice.focus();
			await page.keyboard.press('Tab');
			await expect(unit).toBeFocused();
			await page.keyboard.press('Enter');
			await expect(page.getByRole('option', { name: 'Stunden', exact: true })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(unit).toBeFocused();
			await expect(unit).toHaveText('Tage');
		},
	);
});

test(
	'keeps a maximum-length booking preview and its actions inside the card after a resize',
	{ tag: ['@booking', '@settings', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/booking');
		const name = page.getByLabel('Öffentlicher Kurzname');
		const preview = page.getByRole('link', { name: 'Vorschau öffnen' });
		const live = await preview.getAttribute('href');
		const settings = page.getByRole('form', { name: 'Buchungseinstellungen' });
		const slug = 'praxis-' + 'a'.repeat(41);
		await name.fill(slug);
		await expect(page.getByText(/Vorschau nach dem Speichern/)).toContainText(slug);
		await expect(preview).toHaveAttribute('href', live!);
		// Moving from landscape to portrait also exercises the full-width fieldset and its legend in WebKit.
		for (const width of [1440, 1024, 720, 320, 390]) {
			await page.setViewportSize({ width, height: 844 });
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			await expect
				.poll(() =>
					settings.evaluate((form) => {
						const bounds = form.getBoundingClientRect();
						return [...form.querySelectorAll('section')].every((card) => {
							const box = card.getBoundingClientRect();
							return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
						});
					}),
				)
				.toBe(true);
		}
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(preview).toHaveAttribute('href', new RegExp('/book/' + slug + '$'));
		await page.setViewportSize({ width: 320, height: 844 });
		for (const action of [page.getByRole('button', { name: 'Link kopieren', exact: true }), preview]) {
			await expect(action).toBeVisible();
			const fits = await action.evaluate((node) => {
				const box = node.getBoundingClientRect();
				const content = document.createRange();
				content.selectNodeContents(node);
				return [...content.getClientRects()].every((r) => r.left >= box.left && r.right <= box.right);
			});
			expect(fits).toBe(true);
		}
	},
);

test(
	'switching public booking preserves a pending short name until saved',
	{ tag: ['@booking', '@settings'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/booking');
		const name = page.getByLabel('Öffentlicher Kurzname');
		const enabled = page.getByRole('switch', { name: /Online-Buchung aktiv/ });
		const link = page.getByRole('link', { name: 'Vorschau öffnen' });
		const live = await link.getAttribute('href');
		const initial = await enabled.getAttribute('aria-checked');
		await name.fill('praxis-entwurf');
		await enabled.click();
		await expect(page.getByText('Änderungen gespeichert').first()).toBeVisible();
		await expect(enabled).toHaveAttribute('aria-checked', initial === 'true' ? 'false' : 'true');
		await expect(enabled).toBeEnabled();
		await expect(name).toHaveValue('praxis-entwurf');
		await expect(link).toHaveAttribute('href', live!);
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(link).toHaveAttribute('href', /book\/praxis-entwurf$/);
	},
);

test(
	'keeps the selected booking tab clear of the edge fades after a resize',
	{ tag: ['@booking', '@settings', '@layout'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.goto('/#/settings/booking');
		const monday = page.getByRole('group', { name: 'Montag', exact: true });
		const week = page.getByRole('tab', { name: 'Wochenplan' });
		await week.click();
		await expect(monday).toBeVisible();
		const picked = page.getByRole('tab', { selected: true });
		const readable = () =>
			picked.evaluate((button) => {
				const row = button.parentElement!;
				const edge = row.getBoundingClientRect();
				const item = button.getBoundingClientRect();
				const padding = parseFloat(getComputedStyle(row).scrollPaddingLeft);
				return (
					item.left >= edge.left + Math.min(row.scrollLeft, padding) - 1 &&
					item.right <= edge.right - Math.min(row.scrollWidth - row.scrollLeft - row.clientWidth, padding) + 1
				);
			});
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect.poll(readable).toBeTruthy();
			await expect(week).toHaveAttribute('aria-selected', 'true');
		}
		for (const key of ['End', 'Home', 'ArrowLeft', 'ArrowRight']) {
			await page.keyboard.press(key);
			await expect(picked).toBeFocused();
			await expect.poll(readable).toBeTruthy();
		}
	},
);
