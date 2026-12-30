import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function invoicesTests() {
	test(
		'shows the complete invoice dates and keeps unit prices editable on a narrow phone',
		{ tag: '@finance' },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width: 320, height: 710 });
			await page.goto('/#/finance/invoices/new');
			await page.getByRole('button', { name: 'Position hinzufügen' }).click();
			await expect(page.locator('#inv-from')).toHaveCount(0);
			await page.getByRole('button', { name: 'Leistungszeitraum bearbeiten' }).click();
			await expect(page.locator('#inv-from')).toBeFocused();
			for (const id of ['inv-date', 'inv-from', 'inv-to']) {
				expect((await page.locator('#' + id).boundingBox())!.width).toBeGreaterThanOrEqual(144);
			}
			const price = page.getByRole('textbox', { name: 'Preis CHF' }).first();
			await price.fill('1234.90');
			expect((await price.boundingBox())!.width).toBeGreaterThanOrEqual(80);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
		},
	);

	test(
		'lays the invoice editor out as a sheet with an inspector that offers what was billed before',
		{ tag: '@finance' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/finance/invoices/new');
			const sheet = page.getByRole('region', { name: 'Vorschau der Rechnung' });
			const inspector = page.getByRole('complementary', { name: 'Angaben zur Rechnung' });
			// No recipient yet: the sheet says what belongs into the address block.
			await expect(sheet.getByText('Empfänger wählen')).toBeVisible();
			const [paper, panel] = [(await sheet.boundingBox())!, (await inspector.boundingBox())!];
			expect(panel.x).toBeGreaterThanOrEqual(paper.x + paper.width - 1);
			expect(panel.width).toBe(384);

			await inspector.getByRole('combobox').first().click();
			await page.getByRole('option').nth(1).click();
			await expect(sheet.getByText('Empfänger wählen')).toHaveCount(0);
			await inspector
				.getByRole('list', { name: 'Vorschläge' })
				.getByRole('button', { name: '7301 Sitzungspauschale allgemeine Physiotherapie' })
				.click();
			await expect(inspector.getByLabel('Beschreibung').first()).toHaveValue(
				'Sitzungspauschale allgemeine Physiotherapie',
			);
			await expect(sheet.getByRole('cell', { name: 'Sitzungspauschale allgemeine Physiotherapie' })).toBeVisible();
			await inspector.getByRole('button', { name: 'Position 1 entfernen' }).click();
			await expect(inspector.getByLabel('Beschreibung')).toHaveCount(0);

			// The bar stays while the page scrolls; the inspector keeps its own scroll area below it.
			await page.mouse.move(500, 500);
			await page.mouse.wheel(0, 400);
			await expect.poll(async () => (await page.getByRole('heading', { level: 1 }).boundingBox())!.y).toBeLessThan(60);
			expect((await inspector.boundingBox())!.y).toBeGreaterThanOrEqual(55);
		},
	);

	test(
		'asks for the IBAN in the invoice editor while the payment part has no account',
		{ tag: ['@finance', '@settings'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/settings');
			await page.getByRole('button', { name: 'CH93 0076 2011 6238 5295 7' }).click();
			await page.getByRole('textbox', { name: 'IBAN', exact: true }).fill('');
			await page.keyboard.press('Enter');
			await expect(page.getByText('IBAN gespeichert', { exact: true })).toBeVisible();
			await page.getByRole('button', { name: 'CH44 3199 9123 0008 8901 2' }).click();
			await page.getByRole('textbox', { name: 'QR-IBAN (optional)' }).fill('');
			await page.keyboard.press('Enter');
			await expect(page.getByText('QR-IBAN (optional) gespeichert')).toBeVisible();
			await page.goto('/#/finance/invoices/new');
			const hint = page.getByRole('region', { name: 'IBAN für den Zahlteil' });
			await hint.getByLabel('IBAN').fill('CH00 1234');
			await hint.getByRole('button', { name: 'Speichern' }).click();
			await expect(hint.getByText('Bitte gib eine gültige Schweizer IBAN ein.', { exact: false })).toBeVisible();
			await expect(hint.getByLabel('IBAN')).toHaveAttribute('aria-invalid', 'true');
			await hint.getByLabel('IBAN').fill('CH93 0076 2011 6238 5295 7');
			await hint.getByRole('button', { name: 'Speichern' }).click();
			await expect(hint).toHaveCount(0);
			await expect(
				page.getByRole('region', { name: 'Vorschau der Rechnung' }).getByText('CH93 0076 2011 6238 5295 7'),
			).toBeVisible();
		},
	);

	test('outstanding invoices keep one due date and amount on a small screen', { tag: '@finance' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/finance');
		await page.getByRole('button', { name: 'Anzeigen', exact: true }).click();
		const row = page
			.getByRole('table', { name: 'Rechnungen' })
			.getByRole('row')
			.filter({ has: page.getByRole('link') })
			.first();
		for (const width of [320, 390, 1440]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(row.locator('time:visible')).toHaveCount(1);
			await expect(row.locator('strong:visible')).toHaveCount(width < 400 ? 1 : 0);
			await expect(row).toContainText('CHF');
			for (const value of await page.locator('.invoice-figures dd').all()) {
				expect(
					await value.evaluate(
						(el) => el.getBoundingClientRect().height <= parseFloat(getComputedStyle(el).lineHeight) + 1,
					),
				).toBe(true);
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		}
	});

	test('suggests each tariff position once on a new invoice', { tag: ['@finance', '@physio'] }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/finance/invoices/new');
		const suggestions = page.getByRole('list', { name: 'Vorschläge' }).getByRole('button');
		await expect(suggestions.first()).toBeVisible();
		const labels = await suggestions.allInnerTexts();
		// The tariff offers the positions; earlier «Tarifposition 7301 · …» lines would repeat them.
		const codes = labels.flatMap((label) => /\b\d{4}\b/.exec(label) ?? []);
		expect(new Set(codes).size).toBe(codes.length);
		expect(new Set(labels).size).toBe(labels.length);
		expect(labels.filter((label) => label.startsWith('Tarifposition'))).toEqual([]);
	});

	test(
		'shows finance links in two rows and keeps booking tabs keyboard accessible on a phone',
		{ tag: ['@finance', '@settings'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 844 });
			await signIn(page);
			await page.goto('/#/finance/reports');
			const sections = page.getByRole('navigation', { name: 'Finanzen' });
			const current = sections.getByRole('link', { name: 'Buchhaltung' });
			await expect(current).toHaveAttribute('aria-current', 'page');
			// All four destinations fit without scrolling, even when the last one is current.
			const tops = await sections
				.getByRole('link')
				.evaluateAll((links) => links.map((link) => link.getBoundingClientRect().top));
			expect(new Set(tops.map(Math.round)).size).toBe(2);
			expect(await sections.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);
			const navBox = (await sections.boundingBox())!;
			const linkBox = (await current.boundingBox())!;
			expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(navBox.x + navBox.width + 1);
			await page.goto('/#/settings/booking');
			const tabs = page.getByRole('tablist', { name: 'Online-Buchung' });
			await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Buchungseinstellungen');
			await tabs.getByRole('tab', { selected: true }).focus();
			await page.keyboard.press('End');
			await expect(tabs.getByRole('tab', { selected: true })).toContainText('Freigabe-Inbox');
			await expect(page.getByRole('tabpanel', { name: /Freigabe-Inbox/ })).toBeVisible();
		},
	);

	test('shows a searchable choice like a plain one', { tag: '@finance' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/finance/invoices/new');
		const recipient = page.getByRole('combobox', { name: 'Empfänger' });
		await expect(recipient).toBeVisible();
		const look = (locator: typeof recipient) =>
			locator.evaluate((element) => {
				const style = getComputedStyle(element);
				return [style.borderTopLeftRadius, style.height, style.fontWeight, style.backgroundColor].join(' ');
			});
		await page.goto('/#/finance/expenses');
		await page
			.getByRole('button', { name: /Ausgabe erfassen|Neue Ausgabe/ })
			.first()
			.click();
		const plain = page.getByRole('dialog').getByRole('combobox').first();
		await expect(plain).toBeVisible();
		const plainLook = await look(plain);
		await page.keyboard.press('Escape');
		await page.goto('/#/finance/invoices/new');
		expect(await look(page.getByRole('combobox', { name: 'Empfänger' }))).toBe(plainLook);
	});

	for (const width of [1440, 390, 320]) {
		test(
			`keeps «Rechnung stellen» in reach and the sheet a full-screen preview on a phone at ${width}px`,
			{
				tag: ['@finance'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/finance/invoices/new');
				const term = page.getByRole('textbox', { name: 'Zahlungsfrist', exact: true });
				await expect(term).toHaveValue('30');
				await expect(page.getByText('Tage', { exact: true })).toBeVisible();
				const issue = page.getByRole('button', { name: 'Rechnung stellen' });
				await expect(issue).toHaveCount(1);
				if (width < 768) {
					// Increase the text size after opening the editor. The navigation and action bar can both grow.
					if (width === 320) await page.evaluate(() => (document.documentElement.style.fontSize = '20px'));
					const actions = page.locator('[data-invoice-actions]');
					const nav = page.locator('[data-mobile-nav]');
					await expect(nav).toBeVisible();
					await expect
						.poll(async () => {
							const bar = (await actions.boundingBox())!;
							return bar.y + bar.height - (await nav.boundingBox())!.y;
						})
						.toBeLessThanOrEqual(0.5);
					// At the bottom of the screen, without scrolling.
					const box = (await issue.boundingBox())!;
					expect(box.x + box.width).toBeLessThanOrEqual(width);
					expect(
						await issue.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
					).toBe(true);
					expect(box.y + box.height).toBeLessThanOrEqual(844);
					// Not hidden behind the bottom navigation.
					const onTop = await issue.evaluate((button) => {
						const rect = button.getBoundingClientRect();
						// Its bar, not the navigation: a disabled button lets the point through to the bar behind it.
						return button.parentElement!.contains(
							document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2),
						);
					});
					expect(onTop).toBe(true);
					await page.getByRole('button', { name: 'Vorschau der Rechnung', exact: true }).click();
					const preview = page.getByRole('dialog', { name: 'Vorschau' });
					await expect(preview).toBeVisible();
					// Full screen, the sheet scaled to the width.
					expect((await preview.boundingBox())!.height).toBeGreaterThan(800);
					const sheet = (await preview.locator('.invoice-sheet').boundingBox())!;
					expect(sheet.width).toBeLessThanOrEqual(width);
					expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
				} else {
					await expect(page.getByRole('region', { name: 'Vorschau' })).toBeVisible();
				}
			},
		);
	}

	for (const width of [1440, 390]) {
		test(
			`bundles the start page's hints by kind and leads to the filtered list at ${width}px`,
			{
				tag: ['@shell', '@finance'],
			},
			async ({ page }) => {
				await page.setViewportSize({ width, height: 844 });
				await signIn(page);
				await page.goto('/#/dashboard');
				const overdue = page.getByRole('link', { name: /^Überfällige Rechnungen: \d+/ });
				// One line for all of them, not one per invoice.
				await expect(overdue).toHaveCount(1);
				await overdue.click();
				await expect(page).toHaveURL(/#\/finance\?status=late/);
				await expect(page.getByRole('button', { name: 'Filter, 1 aktiv' })).toBeVisible();
				await expect(
					page.getByRole('region', { name: 'Rechnungen' }).getByText('Bezahlt', { exact: true }),
				).toHaveCount(0);
			},
		);
	}
}
