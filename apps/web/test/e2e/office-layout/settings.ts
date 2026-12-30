import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function settingsTests() {
	test(
		'edits the company address as one group whose postal code suggests the place',
		{ tag: '@settings' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings');
			const company = page.getByRole('region', { name: 'Firmendaten' });
			await company.getByRole('button', { name: /2502 Biel\/Bienne/ }).click();
			const group = company.getByRole('group', { name: 'Adresse' });
			await group.getByRole('textbox', { name: 'PLZ' }).fill('3011');
			// The place the old code had filled in is not kept: Biel/Bienne becomes Bern.
			await expect(group.getByRole('textbox', { name: 'Ort' })).toHaveValue('Bern');
			await group.getByRole('textbox', { name: 'PLZ' }).press('Enter');
			await expect(page.getByText('Adresse gespeichert')).toBeVisible();
			await expect(company.getByRole('button', { name: /3011 Bern/ })).toBeVisible();
		},
	);

	for (const width of [1440, 390]) {
		test(`saves the profile value by value, with undo, at ${width}px`, { tag: ['@settings'] }, async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/settings/profile');
			const personal = page.getByRole('main');
			// No card-wide «Speichern»: a single value saves on Enter or blur, a switch as it changes.
			await expect(personal.getByRole('button', { name: 'Speichern', exact: true })).toHaveCount(0);
			await personal.getByText('Vorname', { exact: true }).locator('xpath=..').getByRole('button').first().click();
			const first = personal.getByRole('textbox', { name: 'Vorname' });
			await first.fill('Besart');
			await first.press('Enter');
			await expect(page.getByText('Vorname gespeichert')).toBeVisible();
			await page.getByRole('button', { name: 'Rückgängig' }).click();
			await expect(personal.getByRole('button', { name: 'Besi', exact: true })).toBeVisible();
			const mail = personal.getByRole('switch', { name: 'Per E-Mail' });
			const was = await mail.getAttribute('aria-checked');
			await mail.click();
			await expect(page.getByText('Benachrichtigungen gespeichert')).toBeVisible();
			await page.reload();
			await expect(personal.getByRole('switch', { name: 'Per E-Mail' })).not.toHaveAttribute('aria-checked', was!);
			// The details come first; no empty section above them.
			const titles = (await personal.getByRole('heading', { level: 2 }).allTextContents()).map((title) => title.trim());
			expect(titles[0]).toBe('Persönliche Angaben');
			expect(titles.indexOf('Benachrichtigungen')).toBe(1);
			expect(titles.indexOf('Meine Unterschrift')).toBeGreaterThan(1);
			await expect(personal.getByText('Meine Arbeitsverträge')).toBeHidden();
			// The password opens on demand: a group of two fields with one button.
			await expect(personal.getByLabel('Aktuelles Passwort')).toBeHidden();
			await personal.locator('summary', { hasText: 'Passwort ändern' }).click();
			await expect(personal.getByLabel('Aktuelles Passwort')).toBeVisible();
			await expect(personal.getByRole('button', { name: 'Neues Passwort speichern' })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		});
	}

	for (const width of [1440, 390]) {
		test(
			`keeps the reminders as one line until «Anpassen» at ${width}px`,
			{ tag: ['@settings', '@finance'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/settings');
				const reminders = page.getByRole('region', { name: 'Mahnwesen' });
				await expect(reminders.getByRole('textbox')).toHaveCount(0);
				await reminders.getByRole('button', { name: 'Anpassen' }).click();
				// The fee is an amount in francs, the interest a percentage: the inputs for those formats.
				const fee = reminders.getByRole('group', { name: '2. Mahnung' }).getByRole('textbox', { name: 'Gebühr' });
				await fee.fill('12,5');
				await fee.blur();
				await expect(fee).toHaveValue('12.50');
				await reminders.getByRole('switch', { name: 'Verzugszins verrechnen' }).click();
				await expect(reminders.getByRole('textbox', { name: 'Zinssatz pro Jahr' })).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
				await reminders.getByRole('button', { name: 'Abbrechen' }).click();
				await expect(reminders.getByRole('textbox')).toHaveCount(0);
				await expect(reminders).toContainText('ohne Gebühr');
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`keeps the label catalog free of form fields until something is changed at ${width}px`,
			{ tag: ['@settings', '@contacts'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/settings/labels');
				const main = page.getByRole('main');
				const group = main.getByRole('region').first();
				await expect(group).toBeVisible();
				// Titles and values are text; no permanent «Neue Gruppe» form.
				await expect(main.getByRole('textbox', { name: 'Name der Gruppe' })).toHaveCount(0);
				await expect(main.getByRole('textbox', { name: 'Name des Werts' })).toHaveCount(0);
				const filter = main.getByRole('searchbox', { name: 'Gruppe oder Wert suchen' });
				await filter.fill('hausarzt');
				await expect(main.getByRole('region')).toHaveCount(1);
				await expect(group.getByText('Spital', { exact: true })).toBeVisible();
				await filter.clear();
				// A value moves with the arrow keys on its grip, and the grip keeps the focus.
				const values = group.getByRole('list').first().getByRole('listitem');
				const first = ((await values.first().innerText()).trim().split('\n').at(-1) ?? '').trim();
				const grip = group.getByRole('button', { name: `«${first}» verschieben` });
				await grip.focus();
				await page.keyboard.press('ArrowDown');
				await expect(values.nth(1)).toContainText(first);
				await expect(group.getByRole('button', { name: `«${first}» verschieben` })).toBeFocused();
				await expect(group.getByRole('status')).toHaveText(`«${first}» an Position 2`);
				// A group's name edits in place; a new group opens in a dialog.
				const title = group.getByRole('heading', { level: 3 }).getByRole('button');
				await title.click();
				await expect(group.getByRole('textbox', { name: 'Name der Gruppe' })).toBeFocused();
				await page.keyboard.press('Escape');
				await main.getByRole('button', { name: 'Neue Gruppe' }).click();
				const dialog = page.getByRole('dialog', { name: 'Neue Gruppe' });
				await dialog.getByLabel('Name der Gruppe').fill('Sprache');
				await dialog.getByRole('button', { name: 'Gruppe anlegen' }).click();
				await expect(dialog).toBeHidden();
				await expect(main.getByRole('region', { name: 'Sprache' })).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`shows the current plan first and compares plans on request at ${width}px`,
			{ tag: ['@settings'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/settings/billing');
				const plan = page.getByRole('main').locator('[data-slot="card"]').filter({ hasText: 'Dein Abo' });
				await expect(plan).toBeInViewport({ ratio: 1 });
				// Compare the row at desktop and mobile widths, including paid and open invoices.
				const numbers = page.getByText(/^CL-\d{6}-/);
				await expect(numbers.first()).toBeVisible();
				await expect
					.poll(() =>
						numbers.first().evaluate((item) => {
							const date = item.nextElementSibling!;
							return date.getBoundingClientRect().top >= item.getBoundingClientRect().bottom;
						}),
					)
					.toBe(width === 390);
				for (const size of width === 390 ? [320, 360, 390] : [width]) {
					await page.setViewportSize({ width: size, height: 844 });
					await expect
						.poll(() =>
							numbers.evaluateAll((items) =>
								items
									.filter((item) => {
										const range = document.createRange();
										range.selectNodeContents(item);
										return range.getClientRects().length !== 1 || item.scrollWidth > item.clientWidth + 1;
									})
									.map((item) => item.textContent),
							),
						)
						.toEqual([]);
				}
				// The comparison waits for «Abo wechseln»; a lower plan is never the blue button.
				await expect(page.getByRole('tab', { name: /Jährlich/ })).toBeHidden();
				const change = plan.locator('button[aria-controls="plan-comparison"]');
				await expect(change).toHaveText('Abo wechseln');
				await change.click();
				await expect(change).toHaveAttribute('aria-expanded', 'true');
				await expect(change).toHaveText('Vergleich schliessen');
				await expect(page.getByText('Dein aktuelles Abo')).toBeVisible();
				for (const downgrade of await page.getByRole('button', { name: /zurückstufen$/ }).all())
					await expect(downgrade).not.toHaveClass(/bg-primary/);
				// A module that is switched off says what that means.
				await expect(page.getByText('Ausgeschaltet: nicht im Menü, die Daten bleiben erhalten.').first()).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`recommends the CLinks storage and keeps own buckets behind a disclosure at ${width}px`,
			{ tag: ['@settings', '@documents'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/settings/storage');
				await expect(page.getByRole('radio', { name: /^CLinks-Speicher \(empfohlen\)/ })).toBeChecked();
				const own = page
					.locator('details')
					.filter({ has: page.locator('summary', { hasText: 'Eigenen Speicher verbinden' }) });
				await expect(own).not.toHaveAttribute('open');
				await expect(page.getByText('Maximal 1 MB pro Datei', { exact: true })).toBeVisible();
				await expect(page.getByRole('progressbar')).toHaveCount(0);
				await own.locator('summary').click();
				expect(await own.getByRole('radio').count()).toBeGreaterThanOrEqual(3);
				await own.getByRole('radio').first().check();
				await expect(page.getByRole('textbox', { name: 'Bucket' })).toBeVisible();
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`puts every switch to the right of its text and saves the library at once at ${width}px`,
			{ tag: ['@settings', '@media'] },
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/settings/media');
				await expect(page.getByRole('heading', { level: 1, name: 'Videothek' })).toBeVisible();
				// What the page is for and that every change applies at once: behind the «i» next to the title.
				await page.getByRole('button', { name: 'Mehr zu «Videothek»' }).click();
				await expect(page.getByText('Jede Änderung gilt sofort.', { exact: false })).toBeVisible();
				await page.keyboard.press('Escape');
				const sales = page.getByRole('switch', { name: 'Neue Verkäufe erlauben' });
				const text = page.locator('label', { hasText: /^Neue Verkäufe erlauben$/ });
				const [switchBox, textBox] = await Promise.all([sales.boundingBox(), text.boundingBox()]);
				expect(switchBox!.x).toBeGreaterThan(textBox!.x + textBox!.width);
				// The explanation sits behind the «i», not under every switch.
				await page.getByRole('button', { name: 'Mehr zu «Neue Verkäufe erlauben»' }).click();
				await expect(page.getByRole('tooltip')).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(page.getByRole('button', { name: 'Speichern', exact: true })).toHaveCount(0);
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			},
		);
	}

	test(
		'keeps security validation with the open profile control and cancels the privacy dialog',
		{ tag: ['@auth', '@settings'] },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width: 320, height: 844 });
			await page.goto('/#/settings/profile');
			const security = page.getByRole('region', { name: 'Sicherheit' });
			await security.locator('summary', { hasText: 'Passwort ändern' }).click();
			await security.getByLabel('Aktuelles Passwort', { exact: true }).fill('wrong-demo');
			await security.getByLabel('Neues Passwort', { exact: true }).fill('invalid');
			await security.getByRole('button', { name: 'Neues Passwort speichern' }).click();
			await expect(security.getByText('Das Passwort ist falsch.')).toBeVisible();
			await security.locator('summary', { hasText: 'Passwort ändern' }).click();
			await security.getByRole('button', { name: 'Aktivieren', exact: true }).click();
			await security.getByLabel('Code', { exact: true }).fill('000000');
			await security.getByRole('button', { name: 'Bestätigen' }).click();
			await expect(security.getByText('Der Code ist ungültig.')).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
			await security.getByRole('button', { name: 'Abbrechen' }).click();
			await page.goto('/#/settings/privacy');
			await expect(page.getByRole('region', { name: 'Datenhaltung' })).toBeVisible();
			await page.getByRole('button', { name: 'Konto endgültig löschen' }).click();
			await expect(page.getByRole('dialog')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.getByRole('dialog')).toBeHidden();
		},
	);
}
