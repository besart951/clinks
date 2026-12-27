import { test, expect, type Page } from '@playwright/test';
test.skip(!!process.env.VITE_API_URL, 'Standalone synthetic booking in the browser demo.');
async function enter(page: Page, series = false) {
	await page.clock.install({ time: new Date('2026-11-23T07:00:00Z') });
	await page.goto('/#/book/demo-physio');
	await expect(page.getByRole('heading', { name: 'Online-Buchung' })).toBeVisible();
	if (series) await page.getByRole('radio', { name: /Folgetermin-Serie/ }).check();
	await page.getByRole('button', { name: 'Weiter', exact: true }).click();
}
async function first(page: Page) {
	await page.getByRole('button', { name: 'Nächster freier Termin' }).click();
	return page.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ }).first();
}
async function patient(page: Page) {
	await page.getByRole('button', { name: 'Weiter', exact: true }).click();
	await page.getByRole('button', { name: 'Bestätigungscode anfordern' }).click();
	await expect(page.getByLabel('Vorname', { exact: true })).toBeFocused();
	const note = page.getByLabel(/Anliegen/);
	await expect(note).toHaveAccessibleDescription(/Bitte keine sensiblen Diagnosen eintragen.*0\/300/);
	await note.fill('Ersttermin');
	await expect(note).toHaveAccessibleDescription(/10\/300/);
	if (page.viewportSize()!.width >= 1024) {
		// A missing postcode has a hint below it. The optional date must stay level with it.
		const postcode = page.getByLabel('Postleitzahl', { exact: true });
		const birthday = page.getByLabel(/Geburtsdatum/);
		await expect(postcode).toHaveAttribute('aria-invalid', 'true');
		const tops = await Promise.all(
			[postcode, birthday].map((field) => field.evaluate((el) => el.getBoundingClientRect().top)),
		);
		expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
	}
	const fields = {
		Vorname: 'Test',
		Nachname: 'Muster',
		'E-Mail-Adresse': 'therapie@example.invalid',
		'Telefonnummer mit Vorwahl': '+41790000000',
		Strasse: 'Testweg',
		Hausnummer: '3',
		Postleitzahl: '4000',
		Ort: 'Basel',
	};
	for (const [label, value] of Object.entries(fields))
		await page.getByRole('textbox', { name: label, exact: false }).fill(value);
	await page.getByLabel('Ich stimme der Datenschutzerklärung zu.').check();
	await page.getByLabel('Ich bestätige die Storno- und Ausfallregelung.').check();
	await page.getByRole('button', { name: 'Bestätigungscode anfordern' }).click();
	await page.getByLabel('Sechsstelliger Bestätigungscode').fill('999999');
	await page.getByRole('button', { name: 'Buchung bestätigen' }).click();
	await expect(page.getByRole('alert')).toContainText('Code stimmt nicht');
	await page.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
	await expect(page.getByRole('alert')).toHaveText('The code is incorrect. Check all six digits.');
	const code = page.locator('input[autocomplete="one-time-code"]');
	await expect(code).toHaveValue('999999');
	await expect(code).toHaveAttribute('aria-invalid', 'true');
	await expect(code).toHaveAccessibleDescription('The code is incorrect. Check all six digits.');
	await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de-CH');
	await expect(page.getByRole('alert')).toContainText('Code stimmt nicht');
	await expect(code).toHaveAccessibleDescription('Der Code stimmt nicht. Prüfe die sechs Ziffern.');
	await page.getByLabel('Sechsstelliger Bestätigungscode').fill('000000');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(code).not.toHaveAttribute('aria-invalid', 'true');
	await page.getByRole('button', { name: 'Buchung bestätigen' }).click();
	await expect(page.getByRole('heading', { name: 'Termin verbindlich gebucht' })).toBeVisible();
}
for (const [width, height] of [
	[320, 700],
	[390, 844],
	[1440, 900],
])
	test(
		'guest booking and management at ' + width + 'px',
		{ tag: width === 1440 ? ['@booking', '@smoke'] : '@booking' },
		async ({ page }) => {
			await page.setViewportSize({ width, height });
			await enter(page);
			if (width === 1440) {
				// A practice administrator has chosen an existing template for new instant bookings.
				await page.evaluate(() => {
					const tenantId = '01904200-4910-7000-8000-000000000001';
					const id = '01904200-4910-7000-8000-000000000004';
					const key = 'clinks.demo.booking.v1.' + tenantId;
					const practice = JSON.parse(localStorage.getItem(key)!);
					practice.settings.defaultContractTemplateId = id;
					localStorage.setItem(key, JSON.stringify(practice));
					localStorage.setItem(
						'clinks.workspace.database.v2',
						JSON.stringify({
							tenants: [
								{
									id: tenantId,
									name: practice.brand.name,
									locale: 'de-CH',
									address: practice.brand.address,
									invoiceSettings: {},
									enabledModules: ['physio'],
								},
							],
						}),
					);
					localStorage.setItem(
						'clinks.demo.contracts.v1',
						JSON.stringify({
							templates: [
								{
									id,
									tenantId,
									title: 'Behandlungsvertrag',
									scope: 'physio',
									kind: 'editor',
									locale: 'de-CH',
									requireOtp: false,
									allowRecipientDecline: true,
									signingOrder: 'parallel',
									defaultExpiryHours: 168,
									archived: false,
									revision: 1,
									version: {
										id: '01904200-4910-7000-8000-000000000005',
										templateId: id,
										versionNumber: 1,
										fields: [
											{ id: 'sig', roleKey: 'patient', type: 'signature', required: true, label: 'Unterschrift' },
										],
										signerRoles: [{ key: 'patient', kind: 'external', order: 1, required: true, label: 'Patient:in' }],
										documentJson: {
											type: 'doc',
											content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Testvereinbarung' }] }],
										},
									},
									versions: [],
								},
							],
							signatures: {},
							receipts: [],
							contracts: [],
						}),
					);
				});
			}
			const slot = await first(page);
			await expect(slot).toBeVisible();
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
			).toBe(true);
			const days = page.locator('button[data-date]');
			const box = await days.first().boundingBox();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
			const p = test.info().outputPath('public-calendar-' + width + '.png');
			await page.screenshot({ path: p });
			await test.info().attach('calendar-' + width, { path: p, contentType: 'image/png' });
			await slot.click();
			await patient(page);
			if (width === 1440) {
				await expect(page.getByRole('link', { name: /jetzt online unterschreiben/i })).toHaveAttribute(
					'href',
					/#\/contract-sign\//,
				);
			}
			const download = page.waitForEvent('download');
			await page.getByRole('button', { name: 'Kalenderdatei herunterladen' }).click();
			expect((await download).suggestedFilename()).toMatch(/\.ics$/);
			await page.getByRole('link', { name: 'Buchung verwalten' }).click();
			if (width === 320) {
				await expect(page.getByRole('button', { name: 'Termin umbuchen' })).toBeDisabled();
				await expect(page.getByText(/Online-Frist ist abgelaufen/)).toBeVisible();
			}
		},
	);
test('builds a recurring series or a basket and changes an appointment', { tag: '@booking' }, async ({ page }) => {
	await enter(page, true);
	await page.getByRole('radio', { name: 'Terminkorb' }).check();
	const slot = await first(page);
	await slot.click();
	await page
		.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ })
		.nth(3)
		.click();
	await expect(page.getByRole('button', { name: 'Weiter', exact: true })).toBeEnabled();
	await page.getByRole('radio', { name: 'Wiederkehrend vorschlagen' }).check();
	await page.getByRole('button', { name: 'Nächster Monat' }).click();
	const days = page.locator('button[data-date]:enabled');
	await days.first().click();
	await page
		.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ })
		.first()
		.click();
	const alt = page.getByRole('button', { name: /Ausweichtermin übernehmen/ });
	for (const btn of await alt.all()) await btn.click();
	await patient(page);
	await page.getByRole('link', { name: 'Buchung verwalten' }).click();
	await expect(page.getByRole('button', { name: 'Termin umbuchen' })).toHaveCount(2);
	await page.getByRole('button', { name: 'Termin umbuchen' }).first().click();
	await page.getByRole('button', { name: 'Nächster Monat' }).click();
	await page.locator('button[data-date]:enabled').nth(8).click();
	await page
		.getByRole('button', { name: /^\d\d:\d\d – \d\d:\d\d$/ })
		.first()
		.click();
	await page.getByRole('button', { name: 'Umbuchung bestätigen' }).click();
	await expect(page.getByRole('status')).toContainText('gebucht');
	await page.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
	await expect(page.getByRole('status')).toContainText('Your new appointment is booked.');
	await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de-CH');
	await expect(page.getByRole('status')).toContainText('Der neue Termin ist gebucht.');
	await page.getByRole('button', { name: 'Termin absagen' }).first().click();
	await page.getByLabel('Alle verbleibenden Termine dieser Serie absagen').check();
	await page.getByRole('button', { name: 'Absage bestätigen' }).click();
	await expect(page.getByText('Abgesagt', { exact: true })).toHaveCount(2);
	await page.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
	await expect(page.getByRole('status')).toContainText('The appointment was cancelled.');
	await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de-CH');
	await expect(page.getByRole('status')).toContainText('Der Termin wurde abgesagt.');
});

test(
	'respects practice branding and changes the booking summary with its available width',
	{ tag: '@booking' },
	async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.clock.install({ time: new Date('2026-11-23T07:00:00Z') });
		await page.goto('/#/book/demo-physio');
		const main = page.getByRole('main');
		await expect(main.locator('.guest-head')).toHaveCSS('border-bottom-color', 'rgb(23, 100, 75)');
		await expect(main).toHaveCSS('background-color', 'rgb(0, 0, 0)');
		await expect(main.getByRole('heading', { name: 'Behandlung' })).toBeVisible();
		const summary = main.locator('aside details');
		await expect(summary).toHaveJSProperty('open', true);
		await page.setViewportSize({ width: 320, height: 740 });
		await expect(summary).toHaveJSProperty('open', false);
		await summary.locator('summary').press('Enter');
		await expect(summary).toHaveJSProperty('open', true);
		await page.emulateMedia({ colorScheme: 'light' });
		await expect(main).toHaveCSS('background-color', 'rgb(244, 245, 250)');
		await expect(main.locator('.guest-panel').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
		await expect(main.locator('.guest-head')).toHaveCSS('border-bottom-color', 'rgb(23, 100, 75)');
		await main.getByRole('button', { name: 'Weiter', exact: true }).click();
		await first(page);
		for (const width of [280, 320, 375, 390, 768, 1024]) {
			await page.setViewportSize({ width, height: 760 });
			const days = main.locator('[data-date]');
			await expect(days.first()).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
			expect((await days.first().boundingBox())!.width).toBeGreaterThanOrEqual(width < 320 ? 36 : 44);
		}
	},
);

test('keeps booking errors in the selected language on missing links', { tag: '@booking' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 740 });
	for (const route of ['/book/demo-abgelaufen', '/booking/manage/abgelaufen']) {
		await page.goto('/#' + route);
		const message = page.getByRole('alert');
		await expect(message).toHaveText('Der Eintrag wurde nicht gefunden.');
		await page.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
		await expect(message).toHaveText('The record was not found.');
		await page.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de-CH');
		await expect(message).toHaveText('Der Eintrag wurde nicht gefunden.');
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	}
});
