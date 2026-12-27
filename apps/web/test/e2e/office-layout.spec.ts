import { expect, test } from '@playwright/test';
import { addContactField, signIn, switchAccount } from './helpers.ts';
import { failOnCspViolations } from './csp-guard.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated office demo.');
failOnCspViolations();

test(
	'selects mail recipients by keyboard and keeps long addresses inside the compose field',
	{ tag: '@mail' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 710 });
		await page.goto('/#/mail');
		await page.getByRole('button', { name: 'Neue Mail' }).click();
		const sheet = page.getByRole('dialog', { name: 'Neue Mail' });
		const to = sheet.getByLabel('An', { exact: true });
		await to.fill('example');
		const option = sheet.locator('ul button').first();
		await to.press('Tab');
		await expect(option).toBeFocused();
		const email = (await option.innerText()).split('\n').at(-1)!;
		await option.press('Enter');
		await expect(sheet.getByRole('button', { name: email + ' entfernen' })).toBeVisible();
		await expect(to).toBeFocused();
		const long = 'therapiekoordination.ostschweiz@praxisgemeinschaft-beispiel.example.ch';
		await to.fill(long);
		await to.press('Enter');
		const remove = sheet.getByRole('button', { name: long + ' entfernen' });
		const field = await to.locator('..').boundingBox();
		const action = await remove.boundingBox();
		expect(action!.x + action!.width).toBeLessThanOrEqual(field!.x + field!.width);
		await remove.click();
		await expect(remove).toHaveCount(0);
	},
);

test('keeps template actions clear of long names on phones', { tag: '@contracts' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 710 });
	await page.goto('/#/mail/templates');
	const row = page.getByRole('listitem').filter({ hasText: 'Terminbestätigung' });
	const title = row.getByText('Terminbestätigung', { exact: true });
	await expect(title).toBeVisible();
	// The ⋯ stays beside the name, never on top of it; the row itself opens the template.
	const rect = await title.boundingBox();
	const action = await row.getByRole('button', { name: /^Aktionen für/ }).boundingBox();
	expect(action!.x).toBeGreaterThanOrEqual(rect!.x + rect!.width);
	await title.click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByLabel('Name')).toHaveValue('Terminbestätigung');
	// Placeholders are chips that insert at the cursor.
	const body = dialog.getByRole('textbox', { name: 'Nachricht' });
	await body.fill('Hallo ');
	await dialog.getByRole('button', { name: 'Vorname' }).click();
	await expect(body).toHaveValue('Hallo {vorname}');
});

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
	'opens a receipt from the phone expense list and keeps a dismissed preview closed',
	{ tag: ['@finance', '@documents'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/finance/expenses');
		await page.getByRole('button', { name: 'Neue Ausgabe' }).click();
		const sheet = page.getByRole('dialog');
		await sheet.locator('#e-description').fill('Büromaterial mit Beleg');
		await sheet.locator('#e-amount').fill('16.50');
		await sheet.locator('input[type=file]').setInputFiles({
			name: 'beleg.png',
			mimeType: 'image/png',
			buffer: Buffer.from(
				'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAOURh6sAAAAASUVORK5CYII=',
				'base64',
			),
		});
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		const receipt = page
			.getByRole('row')
			.filter({ hasText: 'Büromaterial mit Beleg' })
			.getByRole('button', { name: 'Beleg anzeigen' });
		await receipt.click();
		const preview = page.getByRole('dialog', { name: 'beleg.png' });
		await expect(preview.getByRole('img', { name: 'beleg.png' })).toBeVisible();
		const [download] = await Promise.all([
			page.waitForEvent('download'),
			preview.getByRole('button', { name: 'Herunterladen' }).click(),
		]);
		expect(download.suggestedFilename()).toBe('beleg.png');
		expect(await download.failure()).toBeNull();
		await page.keyboard.press('Escape');
		await page.evaluate(() => {
			// Every receipt first checks the offline copy, including an inline demo image.
			const match = Cache.prototype.match;
			Cache.prototype.match = async function (request, options) {
				const url = new URL(request instanceof Request ? request.url : request.toString(), location.href);
				if (!url.pathname.startsWith('/offline/')) return match.call(this, request, options);
				Cache.prototype.match = match;
				document.documentElement.dataset.previewRead = 'waiting';
				await new Promise<void>((resolve) =>
					window.addEventListener('resume-preview', () => resolve(), { once: true }),
				);
				const response = await match.call(this, request, options);
				document.documentElement.dataset.previewRead = 'finished';
				return response;
			};
		});
		await receipt.click();
		await expect(page.getByRole('dialog')).toContainText('Vorschau');
		await expect(page.locator('html')).toHaveAttribute('data-preview-read', 'waiting');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.evaluate(() => window.dispatchEvent(new Event('resume-preview')));
		await expect(page.locator('html')).toHaveAttribute('data-preview-read', 'finished');
		await expect(page.getByRole('dialog')).toHaveCount(0);
	},
);

test(
	'adds optional task fields on demand and resets the menu for the next task',
	{ tag: '@planner' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/planner?new=1');
		const sheet = page.getByRole('dialog');
		await sheet.getByLabel('Titel', { exact: true }).fill('Koordination Telefonat');
		for (const [label, id] of [
			['Beschreibung', 't-description'],
			['Checkliste', 't-checklist'],
			['Kontakt', 't-contact'],
			['Labels', 't-labels'],
		]) {
			const control = sheet.locator('#' + id);
			await expect(control).toHaveCount(0);
			await sheet.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: label, exact: true }).click();
			await expect(control).toBeFocused();
			const box = (await control.boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(390);
		}
		await expect(sheet.getByRole('button', { name: 'Feld hinzufügen' })).toHaveCount(0);
		await sheet.getByLabel('Beschreibung').fill('Rückruf vorbereiten');
		await sheet.getByRole('button', { name: 'Speichern' }).click();
		await expect(sheet).toBeHidden();
		await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).click();
		await expect(sheet.getByLabel('Beschreibung')).toHaveCount(0);
		await expect(sheet.getByRole('button', { name: 'Feld hinzufügen' })).toBeVisible();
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

test(
	'edits who signs what in the template studio with one click per field',
	{ tag: '@contracts' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contracts?tab=templates&scope=general');
		await page.getByRole('button', { name: 'Branchen-Vorlagen anlegen' }).click();
		await page.getByText('Auftragsbestätigung', { exact: true }).first().click();
		const signer = page.getByRole('tabpanel').getByRole('listitem').first();
		const overview = page.getByRole('region', { name: 'Unterschriften' });
		// A field is switched on and off where the signer is described; the overview below the sheet follows.
		const date = signer.getByRole('button', { name: 'Datum' });
		await expect(date).toHaveAttribute('aria-pressed', 'false');
		await date.click();
		await expect(date).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByRole('tab', { name: 'Unterzeichnende' })).toHaveAttribute('aria-selected', 'true');
		await expect(overview.getByRole('button', { name: /^Datum/ })).toHaveCount(1);
		await date.click();
		await expect(overview.getByRole('button', { name: /^Datum/ })).toHaveCount(0);

		// The inspector keeps its own scroll area below the bar while the long sheet scrolls.
		const inspector = page.getByRole('complementary', { name: 'Einstellungen der Vorlage' });
		await page.mouse.move(500, 500);
		await page.mouse.wheel(0, 600);
		await expect.poll(async () => (await page.getByLabel('Vertragstitel').boundingBox())!.y).toBeLessThan(40);
		const bar = (await page.locator('.stuck-bar').boundingBox())!;
		expect(Math.abs((await inspector.boundingBox())!.y - (bar.y + bar.height))).toBeLessThan(2);
		expect((await page.getByRole('toolbar').first().boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);

		// The link's validity is one choice of the usual spans; anything else is entered in hours.
		await page.getByRole('tab', { name: 'Layout & Versand' }).click();
		const validity = page.getByRole('group', { name: 'Gültigkeit des Signaturlinks' });
		await expect(validity.getByRole('radio', { name: '7 Tage' })).toBeChecked();
		await validity.getByText('14 Tage').click();
		await expect(validity.getByRole('radio', { name: '14 Tage' })).toBeChecked();
		await expect(validity.getByLabel('Gültigkeit in Stunden')).toHaveCount(0);
		await validity.getByText('Andere').click();
		await expect(validity.getByLabel('Gültigkeit in Stunden')).toHaveValue('336');
	},
);

test(
	'shows what each folder occupies and narrows the files by shortcut and type',
	{ tag: '@documents' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/documents');
		const tree = page.getByRole('navigation', { name: 'Ordner', exact: true });
		// Each folder carries its files and size, subfolders included; the whole store stands at the root.
		await expect(tree.getByRole('listitem').filter({ hasText: 'Verträge' })).toContainText('0.1 KB');
		await expect(tree.getByRole('listitem').first()).toContainText('0.2 KB');
		await expect(tree.getByRole('button', { name: 'Verträge', exact: true })).toBeVisible();
		// The sizes form one column at the right edge of the tree.
		const edges = await tree
			.locator('span[title*="Dateien,"], span[title*="Datei,"]')
			.evaluateAll((spans) => spans.map((span) => Math.round(span.getBoundingClientRect().right)));
		expect(edges.length).toBeGreaterThanOrEqual(3);
		expect(new Set(edges).size).toBe(1);

		// Documents have no quota: the card shows the total and keeps the breakdown behind a disclosure.
		const storage = page.getByRole('region', { name: 'Speicher' }).first();
		await expect(storage).toContainText('0.2 KB belegt');
		await expect(storage.getByRole('list', { name: 'Belegung nach Ordner' })).toBeHidden();
		await storage.locator('summary').click();
		const shares = storage.getByRole('list', { name: 'Belegung nach Ordner' }).getByRole('listitem');
		await expect(shares).toHaveText([/Verträge\s*0\.1 KB/, /Formulare\s*0\.1 KB/, /Ohne Ordner\s*0\.1 KB/]);
		await storage.getByRole('button', { name: /Formulare/ }).click();
		await expect(tree.getByRole('button', { name: 'Formulare', exact: true })).toHaveAttribute('aria-current', 'true');

		// A view across folders: every file attached to a contact, wherever it lies.
		await page.getByRole('button', { name: /^Mit Kontakten verknüpft/ }).click();
		const files = page.getByRole('list', { name: 'Dateien' }).getByRole('listitem');
		await expect(files.filter({ hasText: 'Kostengutsprache.txt' })).toHaveCount(1);
		await expect(page.getByRole('navigation', { name: 'Pfad' })).toContainText('Mit Kontakten verknüpft');
		const types = page.getByRole('group', { name: 'Dateityp' });
		await types.getByRole('button', { name: 'PDF' }).click();
		await expect(types.getByRole('button', { name: 'PDF' })).toHaveAttribute('aria-pressed', 'true');
		await expect(files.filter({ hasText: 'Kostengutsprache.txt' })).toHaveCount(0);
		await types.getByRole('button', { name: 'Andere' }).click();
		await expect(files.filter({ hasText: 'Kostengutsprache.txt' })).toHaveCount(1);
	},
);

test('marks only deviations with a badge', { tag: ['@finance', '@settings', '@time'] }, async ({ page }) => {
	await signIn(page);
	const pill = (text: string) => page.locator('main span.rounded-full', { hasText: new RegExp(`^${text}$`) });
	await page.goto('/#/finance');
	await expect(page.getByRole('cell', { name: 'Bezahlt', exact: true }).first()).toBeVisible();
	await expect(pill('Bezahlt')).toHaveCount(0);
	await expect(pill('Überfällig').filter({ visible: true }).first()).toBeVisible();
	await page.goto('/#/finance/expenses');
	await expect(page.getByRole('cell', { name: 'Verbucht', exact: true }).first()).toBeVisible();
	await expect(pill('Verbucht')).toHaveCount(0);
	await page.goto('/#/settings/team');
	await expect(pill('Aktiv')).toHaveCount(0);
	await page.goto('/#/time');
	await expect(page.getByText('Ausgestempelt')).toHaveCount(0);
});

test(
	'keeps help behind an «i» that opens on click, tap and keyboard',
	{ tag: ['@settings', '@finance', '@planner', '@calendar'] },
	async ({ page }) => {
		await signIn(page);
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: 844 });
			await page.goto('/#/settings/roles');
			await expect(page.getByText('Administrator und Benutzer sind geschützt.', { exact: false })).toBeHidden();
			const info = page.getByRole('button', { name: 'Mehr zu «Rollen & Rechte»' });
			await expect(info).toHaveAttribute('aria-expanded', 'false');
			await info.click();
			const tip = page.getByRole('tooltip');
			await expect(tip).toContainText('Administrator und Benutzer sind geschützt.');
			await expect(info).toHaveAttribute('aria-expanded', 'true');
			const box = (await tip.boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width).toBeLessThanOrEqual(width);
			// The click also counts as hover interest; let its delay run out so it cannot reopen the hint later.
			await page.waitForTimeout(500);
			await page.keyboard.press('Escape');
			await expect(tip).toBeHidden();
			await expect(info).toHaveAttribute('aria-expanded', 'false');
		}
		await page.setViewportSize({ width: 1440, height: 900 });
		for (const [path, name, text] of [
			['/calendar', 'Mehr zu «Kalender»', 'Doppelklicke in eine freie Zeit'],
			['/calendar?view=board&types=tasks', 'Mehr zu «Kalender»', 'Alt + Pfeiltasten'],
			['/finance/payments', 'Mehr zu «Bankdatei importieren»', 'Creditor-Referenz'],
			['/settings', 'Mehr zu «Mahnwesen»', 'Drei Stufen'],
		] as const) {
			await page.goto('/#' + path);
			await expect(page.getByText(text, { exact: false })).toBeHidden();
			await page.getByRole('button', { name }).focus();
			await page.keyboard.press('Enter');
			await expect(page.getByRole('tooltip').filter({ hasText: text })).toBeVisible();
			await page.keyboard.press('Escape');
		}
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

for (const width of [1440, 390]) {
	test(`filters the contacts behind one «Filter» button at ${width}px`, { tag: '@contacts' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await signIn(page);
		await page.goto('/#/contacts');
		const rows = page.locator('tbody tr');
		await expect(rows.first()).toBeVisible();
		const all = await rows.count();
		// Only the search and the button are in the bar; the filters open together.
		await expect(page.getByRole('combobox', { name: 'Art' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Filter', exact: true }).click();
		const panel =
			width < 640 ? page.getByRole('dialog', { name: 'Filter' }) : page.locator('[data-slot="popover-content"]');
		await panel.getByRole('combobox', { name: 'Art' }).click();
		await page.getByRole('option', { name: 'Firma' }).click();
		await expect(page.getByRole('button', { name: 'Filter, 1 aktiv' })).toBeVisible();
		await expect.poll(() => rows.count()).toBeLessThan(all);
		await panel.getByRole('button', { name: 'Filter zurücksetzen' }).click();
		await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeVisible();
		await expect.poll(() => rows.count()).toBe(all);
	});
}

test(
	'shows key figures in one compact style, two per row on a phone',
	{ tag: ['@shell', '@finance', '@insights'] },
	async ({ page }) => {
		await signIn(page);
		for (const [path, name] of [
			['/dashboard', 'Kennzahlen heute'],
			['/finance', 'Kennzahlen Rechnungen'],
			['/insights', 'Kennzahlen'],
		] as const) {
			for (const width of [1440, 390]) {
				await page.setViewportSize({ width, height: 844 });
				await page.goto('/#' + path);
				const figures = page.getByRole('list', { name, exact: true }).or(page.locator(`dl[aria-label="${name}"]`));
				const tiles = figures.locator(':scope > div');
				const perRowAt = width === 390 ? 2 : 4;
				await expect(tiles.first()).toBeVisible();
				// Polled: the page may still settle after the navigation.
				await expect
					.poll(() =>
						tiles
							.evaluateAll((all, max) => {
								const tops = all.map((tile) => Math.round(tile.getBoundingClientRect().top));
								return tops.filter((top) => top === tops[0]).length === Math.min(tops.length, max);
							}, perRowAt)
							.catch(() => false),
					)
					.toBe(true);
			}
		}
	},
);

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

test(
	'keeps deleting out of the way: behind ⋯ in lists, in a danger zone for the account',
	{ tag: ['@mail', '@settings'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/mail/campaigns');
		await expect(page.locator('main').getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
		const actions = page.getByRole('button', { name: /^Aktionen für / }).first();
		await actions.click();
		await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeVisible();
		await page.keyboard.press('Escape');
		await page.goto('/#/mail/templates');
		// Wait for the list: a hash change while the previous page still loads can be undone by it.
		await expect(page.getByRole('button', { name: /^Aktionen für / }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Neue Vorlage' })).toBeVisible();
		await expect(page.locator('main').getByRole('button', { name: 'Löschen', exact: true })).toHaveCount(0);
		await page.goto('/#/settings/billing');
		await expect(page.getByRole('heading', { name: 'Abo & Rechnungen', level: 1 })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Abo kündigen' })).toBeVisible();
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

test('guides phone numbers and amounts while typing', { tag: ['@contacts', '@finance'] }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/contacts');
	await page.locator('tbody tr').first().getByRole('link').first().click();
	const points = page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) });
	await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
	const point = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
	await point.getByRole('combobox', { name: 'Kanal' }).click();
	await page.getByRole('option', { name: 'Telefon', exact: true }).click();
	const number = point.getByRole('textbox', { name: 'Telefon' });
	await number.fill('079 123 45 67');
	await number.blur();
	await expect(number).toHaveValue('+41 79 123 45 67');
	// A foreign number chooses its own country.
	await number.fill('0049 30 1234567');
	await number.blur();
	await expect(number).toHaveValue('+49 301234567');
	await expect(point.getByRole('combobox', { name: 'Ländervorwahl' })).toHaveText('+49');
	await page.keyboard.press('Escape');

	await page.goto('/#/finance/expenses');
	await page.getByRole('button', { name: 'Neue Ausgabe' }).click();
	const amount = page.getByRole('dialog').getByLabel('Betrag inkl. MWST (CHF)');
	await amount.fill('1234,5');
	await amount.blur();
	await expect(amount).toHaveValue('1’234.50');
});

for (const width of [1440, 390]) {
	test(
		`enters an AHV number inline with the grouping and check digit of the form at ${width}px`,
		{ tag: ['@physio', '@contacts'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/physio');
			await page.getByRole('table').getByRole('link').first().click();
			await expect(page).toHaveURL(/#\/physio\/[0-9a-f-]+$/);
			await page.setViewportSize({ width, height: 844 });
			const fields = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
			await fields.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: 'AHV-Nr.' }).click();
			const input = fields.getByRole('textbox', { name: 'AHV-Nr.' });
			await expect(input).toHaveAttribute('inputmode', 'numeric');
			// Grouped while typing, like `AhvInput`; a wrong check digit is caught before saving.
			await input.pressSequentially('7561234567890');
			await expect(input).toHaveValue('756.1234.5678.90');
			await input.press('Enter');
			await expect(fields.getByRole('alert')).toContainText('Prüfziffer');
			await input.press('Backspace');
			await input.pressSequentially('7');
			await expect(input).toHaveValue('756.1234.5678.97');
			await input.press('Enter');
			await expect(input).toHaveCount(0);
			await fields.getByRole('button', { name: 'Anzeigen' }).click();
			await expect(fields.getByRole('button', { name: '756.1234.5678.97' })).toBeVisible();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`suggests the place from the postal code and points out an unknown one at ${width}px`,
		{ tag: '@contacts' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			await addContactField(page, 'Adresse');
			const zip = page.getByRole('textbox', { name: 'PLZ' });
			const city = page.getByRole('textbox', { name: 'Ort' });
			await expect(zip).toHaveAttribute('inputmode', 'numeric');
			await zip.fill('2502');
			await expect(city).toHaveValue('Biel/Bienne');
			// Several places: the suggested one gives way and the person chooses.
			await zip.fill('3900');
			await expect(city).toHaveValue('');
			const places = page.getByRole('group', { name: 'Orte zu 3900' });
			await places.getByRole('button', { name: 'Brig', exact: true }).click();
			await expect(city).toHaveValue('Brig');
			await expect(places).toHaveCount(0);
			// An unknown code is pointed out once the field is left, not while typing.
			await zip.fill('9999');
			await expect(page.getByText('Zu PLZ 9999 ist kein Ort verzeichnet. Bitte prüfen.')).toHaveCount(0);
			await zip.blur();
			await expect(page.getByText('Zu PLZ 9999 ist kein Ort verzeichnet. Bitte prüfen.')).toBeVisible();
			await expect(zip).toHaveAccessibleDescription(/kein Ort verzeichnet/);
		},
	);
}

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
	test(
		`flags a field only after it was filled in, says how to fix it and announces it at ${width}px`,
		{ tag: ['@contacts', '@shell'] },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/contacts');
			await page.locator('tbody tr').first().getByRole('link').first().click();
			await page.setViewportSize({ width, height: 844 });
			const points = page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) });
			await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
			const point = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
			await point.getByRole('combobox', { name: 'Kanal' }).click();
			await page.getByRole('option', { name: 'E-Mail', exact: true }).click();
			const value = point.getByRole('textbox', { name: 'E-Mail' });
			// Opened: the required field is empty, but not an error yet.
			await expect(value).toHaveAttribute('aria-invalid', 'false');
			await expect(point.getByText('Pflichtfeld – bitte ausfüllen.')).toHaveCount(0);
			await value.fill('dora@');
			await expect(value).toHaveAttribute('aria-invalid', 'false');
			await value.blur();
			await expect(value).toHaveAttribute('aria-invalid', 'true');
			const error = point.getByText('Keine gültige E-Mail-Adresse. Format: name@beispiel.ch');
			await expect(error).toBeVisible();
			await expect(value).toHaveAccessibleDescription(/Keine gültige E-Mail-Adresse/);
			await expect(page.locator('.sr-only[aria-live="polite"]')).toHaveText(
				'E-Mail: Keine gültige E-Mail-Adresse. Format: name@beispiel.ch',
			);
			// Fixed: the error goes while typing.
			await value.fill('dora@example.ch');
			await expect(error).toHaveCount(0);
			await expect(value).toHaveAttribute('aria-invalid', 'false');
			await expect(value).not.toHaveAccessibleDescription(/Keine gültige/);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`shows values as text where the role may not change them and keeps one's own role at ${width}px`,
		{ tag: ['@contacts', '@settings', '@auth'] },
		async ({ page, browser }) => {
			await page.setViewportSize({ width, height: 844 });
			// Accounting may read contacts, not change them: no edit affordance at all.
			await signIn(page, 'jonas.keller@stille.ch');
			await page.goto('/#/contacts');
			await page.locator('tbody tr').first().getByRole('link').first().click();
			const master = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
			await expect(master.getByText('Vorname')).toBeVisible();
			await expect(master.getByTitle('Klicken zum Bearbeiten')).toHaveCount(0);
			await expect(master.getByRole('button', { name: 'Feld hinzufügen' })).toHaveCount(0);
			// An administrator changes others' roles, not their own (a second browser: the phone has no account menu).
			const admin = await browser.newPage({ viewport: { width, height: 844 } });
			await signIn(admin);
			await admin.goto('/#/settings/team');
			const own = admin.getByRole('row').filter({ hasText: 'Besi Morina' });
			await expect(own.getByRole('combobox', { name: 'Rolle' })).toHaveCount(0);
			await own.getByRole('button', { name: 'Warum «Administrator» nicht änderbar ist' }).click();
			// The workload beside it is locked for the same reason; only the opened tip is visible.
			await expect(
				admin.getByText('Die eigene Rolle und Sollzeit legt eine andere Person').locator('visible=true'),
			).toBeVisible();
			const other = admin.getByRole('row').filter({ hasText: 'Sandra Roth' });
			await expect(other.getByRole('combobox', { name: 'Rolle' })).toBeVisible();
			await admin.close();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`marks editable values with a pen and shows the rest as plain text at ${width}px`,
		{ tag: ['@physio', '@settings', '@auth'] },
		async ({ page, browser }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/physio');
			await page.getByRole('table').getByRole('link').first().click();
			await expect(page).toHaveURL(/#\/physio\/[0-9a-f-]+$/);
			const master = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
			const editable = master.getByTitle('Klicken zum Bearbeiten').first();
			await expect(editable.locator('svg.lucide-pencil')).toHaveCount(1);
			// Accounting may read the tariff details, not change them: text, no greyed-out form.
			const reader = await browser.newPage({ viewport: { width, height: 844 } });
			await signIn(reader, 'jonas.keller@stille.ch');
			await reader.goto('/#/settings/tariffs');
			const practice = reader.getByRole('region', { name: 'Praxis', exact: true });
			await expect(practice.getByText('GLN der Praxis', { exact: true })).toBeVisible();
			await expect(practice.getByRole('textbox')).toHaveCount(0);
			await expect(reader.locator('fieldset[disabled]')).toHaveCount(0);
			await expect(practice.getByRole('button', { name: 'Speichern' })).toHaveCount(0);
			await reader.close();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`lets the team's manager change a workload in place and shows one's own as text at ${width}px`,
		{ tag: ['@time', '@auth'] },
		async ({ page, browser }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/time');
			await page.getByRole('radio', { name: /^Team/ }).click();
			await page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 100 % · 42:00 h' }).click();
			const percent = page.getByRole('textbox', { name: 'Pensum (%)' });
			await percent.fill('80');
			// The hours follow the percent.
			await expect(page.getByRole('textbox', { name: 'Wochenstunden' })).toHaveValue('33:36');
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByText('Pensum von Sandra Roth gespeichert')).toBeVisible();
			await expect(page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 80 % · 33:36 h' })).toBeVisible();
			// One's own workload is set by someone else: text with the reason, for the manager too.
			await page.getByRole('radio', { name: 'Konten' }).click();
			await expect(page.getByRole('button', { name: /^Pensum von Besi Morina ändern/ })).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Warum «100 % · 42:00 h» nicht änderbar ist' })).toBeVisible();
			// Staff see their own as text and have no team view.
			const staff = await browser.newPage({ viewport: { width, height: 844 } });
			await signIn(staff, 'sandra.roth@stille.ch');
			await staff.goto('/#/time');
			await staff.getByRole('radio', { name: 'Konten' }).click();
			await expect(staff.getByText('100 % · 42:00 h')).toBeVisible();
			await expect(staff.getByRole('button', { name: /^Pensum von/ })).toHaveCount(0);
			await staff.close();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`edits the team in place: function on click, workload beside it, own row protected at ${width}px`,
		{ tag: ['@settings', '@time'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/settings/team');
			const sandra = page.getByRole('row').filter({ hasText: 'Sandra Roth' });
			await page.getByRole('button', { name: /Offene Einladungen [0-9]+/ }).click();
			await expect(page.getByRole('heading', { name: /Offene Einladungen/ })).toBeFocused();
			await expect(sandra.locator('[data-mobile-role]')).toHaveCount(width < 640 ? 1 : 0);
			if (width >= 768) {
				// No permanent inputs: the function is text until it is clicked.
				await expect(sandra.getByRole('textbox')).toHaveCount(0);
				await sandra.getByRole('button', { name: 'Funktion von Sandra Roth ändern: Physiotherapeutin' }).click();
				const input = sandra.getByRole('textbox', { name: 'Funktion von Sandra Roth' });
				await input.fill('Leitende Physiotherapeutin');
				await input.press('Enter');
				await expect(
					sandra.getByRole('button', { name: 'Funktion von Sandra Roth ändern: Leitende Physiotherapeutin' }),
				).toBeVisible();
			} else {
				// On a phone the function is the subtitle under the name.
				await expect(sandra.getByText('Physiotherapeutin', { exact: true }).first()).toBeVisible();
			}
			if (width >= 1024)
				await expect(sandra.getByRole('button', { name: /^Pensum von Sandra Roth ändern/ })).toBeVisible();
			// One's own row: role as text, no signing out or deactivating oneself.
			const own = page.getByRole('row').filter({ hasText: 'Besi Morina' });
			await own.getByRole('button', { name: 'Weitere Aktionen' }).click();
			await expect(page.getByRole('menuitem', { name: 'Deaktivieren' })).toHaveCount(0);
			await page.keyboard.press('Escape');
			// The name leads to the person's page.
			await sandra.getByRole('link', { name: 'Sandra Roth' }).click();
			await expect(page).toHaveURL(/#\/team\/[0-9a-f-]+/);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`says «Nur Ansicht» where the role only reads, instead of greyed-out actions at ${width}px`,
		{
			tag: ['@finance', '@booking', '@auth'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page, 'sandra.roth@stille.ch');
			await page.goto('/#/finance');
			const label = page.getByRole('button', { name: 'Nur Ansicht' });
			await expect(label).toBeVisible();
			await expect(page.getByRole('link', { name: /Neue Rechnung/ })).toHaveCount(0);
			await label.click();
			await expect(page.getByText(/Du kannst hier alles ansehen/)).toBeVisible();
			await page.keyboard.press('Escape');
			await page.goto('/#/finance/payments');
			await expect(page.getByRole('button', { name: 'Nur Ansicht' })).toBeVisible();
			// Online booking: a therapist keeps their own hours, the practice's settings are someone else's.
			await page.goto('/#/settings/booking');
			await expect(page.getByRole('button', { name: 'Eigene Zeiten' })).toBeVisible();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`opens a file with what it needs first: appointment, prescription, one primary action at ${width}px`,
		{
			tag: ['@physio', '@spitex', '@contacts'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/physio');
			await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
			const summary = page.getByRole('region', { name: 'Auf einen Blick' });
			await expect(summary.getByText('Nächster Termin')).toBeVisible();
			await expect(summary.getByText('Verordnungen')).toBeVisible();
			// Reachable without scrolling to the end of the file on a phone.
			const box = (await summary.boundingBox())!;
			expect(box.y).toBeLessThan(844);
			// One blue action in the header, the rest behind ⋯.
			const header = page.locator('main header').first();
			await expect(header.locator('[data-slot="button"].bg-primary')).toHaveCount(1);
			await page.getByRole('button', { name: 'Aktionen für «Giuseppe Hofer»' }).click();
			await expect(page.getByRole('menuitem', { name: 'Kontakt', exact: true })).toBeVisible();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`keeps warnings in view in the lists and filters them from the hint at ${width}px`,
		{
			tag: ['@physio', '@finance', '@spitex'],
		},
		async ({ page, browser }) => {
			await signIn(page);
			await page.setViewportSize({ width, height: 844 });
			await page.goto('/#/physio');
			// The hint stands above the list; a click shows exactly these patients.
			const hint = page.getByRole('button', { name: /brauchen eine neue Verordnung/ });
			await expect(hint).toBeVisible();
			const count = Number((await hint.innerText()).match(/\d+/)?.[0]);
			await hint.click();
			await expect(page.locator('main tbody tr')).toHaveCount(count);
			await expect(page.locator('main tbody time')).toHaveCount(count);
			await expect(page.getByRole('button', { name: 'Filter, 1 aktiv' })).toBeVisible();
			const patients = page.getByRole('region', { name: 'Patient:innen' });
			await expect(
				patients.getByText(/Verordnung (abgelaufen|läuft bald ab)|Keine aktive Verordnung|Fast alle Sitzungen/).first(),
			).toBeVisible();
			// Invoices keep their status, also as cards on a phone.
			await page.goto('/#/finance');
			const invoices = page.getByRole('region', { name: 'Rechnungen' });
			await expect(
				invoices
					.getByText(/Offen|Bezahlt|Überfällig|Entwurf/)
					.locator('visible=true')
					.first(),
			).toBeVisible();
			// Clients: the search and the filters in one bar, the next visit in every row or card.
			// A second browser: after a phone width the sidebar with the workspace switch is folded.
			const spitex = await browser.newPage();
			await signIn(spitex);
			await spitex.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await spitex.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await spitex.setViewportSize({ width, height: 844 });
			await spitex.goto('/#/spitex/clients');
			await expect(spitex.getByRole('button', { name: 'Filter', exact: true })).toBeVisible();
			await expect(
				spitex
					.getByRole('region', { name: 'Klient:innen' })
					.getByText(/\d{2}\.\d{2}\.\d{4}/)
					.locator('visible=true')
					.first(),
			).toBeVisible();
			await spitex.close();
		},
	);
}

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
			await expect(page.getByRole('region', { name: 'Rechnungen' }).getByText('Bezahlt', { exact: true })).toHaveCount(
				0,
			);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`names whom a campaign goes to and when, with its actions behind ⋯ at ${width}px`,
		{ tag: ['@mail'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/mail/campaigns');
			const main = page.getByRole('main');
			await expect(main.getByText(/^Zielgruppe: |^.+ · \d{2}\.\d{2}\.\d{4}/).first()).toBeVisible();
			await expect(main.getByRole('button', { name: 'Duplizieren' })).toHaveCount(0);
			await main
				.getByRole('button', { name: /^Aktionen für / })
				.first()
				.click();
			await expect(page.getByRole('menuitem', { name: 'Duplizieren' })).toBeVisible();
			await page.keyboard.press('Escape');
			await page.goto('/#/mail/templates');
			await expect(main.getByRole('link', { name: 'Einstellungen › E-Mail' })).toBeVisible();
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`keeps the rarer pages calm: contracts, documents, activity and notifications at ${width}px`,
		{ tag: ['@contracts', '@documents', '@shell'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			const main = page.getByRole('main');

			// No contract yet: no filters, but the way to the person's file where a contract is issued.
			await page.goto('/#/contracts');
			await expect(main.getByText('Keine Verträge gefunden.')).toBeVisible();
			await expect(main.getByRole('searchbox', { name: 'Verträge suchen' })).toBeHidden();
			await main.getByRole('link', { name: 'Vertrag erstellen' }).click();
			await expect(page).toHaveURL(/#\/contacts/);

			// Documents: on a phone «Hochladen» stands alone, the rest behind «⋯»; the storage is a quiet line.
			await page.goto('/#/documents');
			const upload = main.getByRole('button', { name: 'Hochladen', exact: true });
			await expect(upload).toBeVisible();
			// The header's button (the folder tree has an icon button of the same name).
			const folder = main.getByRole('button', { name: 'Neuer Ordner', exact: true }).first();
			if (width < 640) {
				await expect(folder).toBeHidden();
				await main.getByRole('button', { name: 'Weitere Aktionen' }).first().click();
				await expect(page.getByRole('menuitem', { name: 'Neuer Ordner' })).toBeVisible();
				await expect(page.getByRole('menuitem', { name: 'Scannen' })).toBeVisible();
				await page.keyboard.press('Escape');
			} else await expect(folder).toBeVisible();
			const storage = main.getByRole('region', { name: 'Speicher' }).filter({ visible: true });
			await expect(storage).toContainText('belegt');
			await expect(storage.getByRole('list', { name: 'Belegung nach Ordner' })).toBeHidden();

			// Activity: the usual periods are one tap; dates only for a period of one's own.
			await page.goto('/#/activity');
			await main.getByRole('button', { name: 'Filter' }).click();
			const period = page.getByRole('group', { name: 'Zeitraum' });
			await expect(period.getByRole('radio', { name: 'Alle' })).toHaveAttribute('aria-checked', 'true');
			await expect(page.getByRole('textbox', { name: 'Von' })).toHaveCount(0);
			await period.getByRole('radio', { name: 'Eigener Zeitraum' }).click();
			await expect(page.getByRole('textbox', { name: 'Von' })).toBeVisible();
			await period.getByRole('radio', { name: '30 Tage' }).click();
			await expect(page.getByRole('textbox', { name: 'Von' })).toHaveCount(0);
			await page.keyboard.press('Escape');
			await expect(main.getByRole('button', { name: 'Filter, 1 aktiv' })).toBeVisible();
			// The whole entry opens its object, not only the small «Öffnen».
			const entry = main.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Öffnen' }) });
			await entry.first().click();
			await expect(page).not.toHaveURL(/#\/activity/);

			// Notifications: an icon per kind, «Ungelesen» spelled out for screen readers.
			await page.goto('/#/notifications');
			// The hash can change before the previous page's list is replaced.
			await expect(main.getByRole('heading', { level: 1, name: 'Benachrichtigungen', exact: true })).toBeVisible();
			const first = main.getByRole('list').getByRole('button').first();
			await expect(first).toBeVisible();
			await expect(first.locator('svg').first()).toBeVisible();
		},
	);
}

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

for (const width of [1440, 390]) {
	test(
		`separates bookkeeping from insights and shows each month's values on demand at ${width}px`,
		{ tag: ['@finance', '@insights'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/finance/reports');
			const main = page.getByRole('main');
			// Bookkeeping only: the receivables by age live in «Auswertungen», reached from here.
			await expect(main.getByText(/nach Alter/)).toHaveCount(0);
			const months = main.getByRole('region', { name: 'Letzte 12 Monate' });
			const month = months.getByRole('button', { name: /: Zahlungseingänge .*, Ausgaben / }).last();
			await month.scrollIntoViewIfNeeded();
			await month.click();
			await expect(page.getByRole('tooltip').filter({ visible: true })).toContainText('Zahlungseingänge');
			await page.keyboard.press('Escape');
			// Month names stay readable on a phone.
			const size = await months
				.locator('li > span')
				.first()
				.evaluate((label) => parseFloat(getComputedStyle(label).fontSize));
			expect(size).toBeGreaterThanOrEqual(12);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			await main.getByRole('link', { name: 'Auswertungen' }).click();
			await expect(page.getByRole('heading', { level: 1, name: 'Auswertungen' })).toBeVisible();
			await expect(page.getByRole('link', { name: 'Finanzen › Buchhaltung' })).toBeVisible();
			// A wide table scrolls in its own region on a phone instead of cutting columns off.
			const overdue = page.getByRole('region', { name: 'Überfällig' });
			await expect(overdue).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`shows tasks and appointments as text to someone who may only read them at ${width}px`,
		{ tag: ['@planner', '@calendar', '@auth'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 844 });
			await signIn(page);
			// The reception reads the planner anyway; for this test it also only reads the calendar.
			await page.goto('/#/settings/roles');
			await page
				.getByRole('navigation', { name: 'Rollen & Rechte' })
				.getByRole('button', { name: /^Empfang \d/ })
				.click();
			await page.getByRole('radiogroup', { name: 'Kalender' }).getByText('Sehen').click();
			await page
				.getByRole('region', { name: 'Ungespeicherte Änderungen' })
				.getByRole('button', { name: 'Speichern' })
				.click();
			await expect(page.getByText('Rolle gespeichert')).toBeVisible();
			await switchAccount(page, 'nicole.weber@stille.ch');
			await page.setViewportSize({ width, height: 844 });
			const sideways = () => page.evaluate(() => document.documentElement.scrollWidth);

			await page.goto('/#/calendar?view=board&types=tasks');
			await page
				.getByRole('region', { name: 'Zu erledigen' })
				.getByRole('listitem')
				.first()
				.getByRole('button')
				.click();
			await expect(page.getByRole('term').filter({ hasText: /^Priorität$/ })).toBeVisible();
			await expect(page.getByText('Bitte bis zum Fälligkeitsdatum erledigen', { exact: false })).toBeVisible();
			await expect(page.getByText('Unterlagen zusammenstellen')).toBeVisible();
			await expect(page.getByRole('button', { name: 'Nur Ansicht' })).toBeVisible();
			// No locked form: no title field, nothing greyed out, no save button.
			await expect(page.getByRole('textbox', { name: 'Titel' })).toHaveCount(0);
			await expect(page.locator('fieldset[disabled]')).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Speichern' })).toHaveCount(0);
			expect(await sideways()).toBeLessThanOrEqual(width);

			await page.goto('/#/calendar?view=day');
			await page.getByRole('grid').first().getByRole('button').first().dblclick();
			const dialog = page.getByRole('dialog', { name: 'Termin', exact: true });
			await expect(dialog.getByRole('term').filter({ hasText: /^Datum & Zeit$/ })).toBeVisible();
			await expect(dialog.getByRole('button', { name: 'Nur Ansicht' })).toBeVisible();
			await expect(dialog.getByRole('textbox')).toHaveCount(0);
			await expect(dialog.locator('fieldset[disabled]')).toHaveCount(0);
			await expect(dialog.getByRole('button', { name: 'Schliessen' }).last()).toBeVisible();
			await expect(dialog).toBeInViewport({ ratio: 1 });
			expect(await sideways()).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`changes a workload from a date on and keeps the earlier one in the history at ${width}px`,
		{ tag: ['@time', '@auth'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/time');
			await page.getByRole('radio', { name: /^Team/ }).click();
			const now = new Date();
			const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
			const iso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`;
			await page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 100 % · 42:00 h' }).click();
			await page.getByRole('textbox', { name: 'Pensum (%)' }).fill('80');
			await page.getByLabel('Gültig ab').fill(iso);
			await page.getByRole('button', { name: 'Speichern' }).click();
			await expect(page.getByText('Pensum von Sandra Roth gespeichert')).toBeVisible();
			// This week still counts full time; the new workload waits for its day.
			const edit = page.getByRole('button', { name: 'Pensum von Sandra Roth ändern: 100 % · 42:00 h' });
			await expect(edit).toBeVisible();
			await edit.click();
			const history = page.getByRole('region', { name: 'Verlauf' });
			const day = `${String(next.getDate()).padStart(2, '0')}.${String(next.getMonth() + 1).padStart(2, '0')}.${next.getFullYear()}`;
			await expect(history.getByRole('listitem').first()).toContainText(`ab ${day}`);
			await expect(history.getByRole('listitem').first()).toContainText('80 % · 33:36 h');
			await expect(history.getByRole('listitem').last()).toContainText(`ab 01.01.${now.getFullYear()}`);
			await expect(history.getByRole('listitem').last()).toContainText('100 % · 42:00 h');
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`switches the calendar's views like tabs and keeps the choice at ${width}px`,
		{ tag: '@calendar' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/calendar');
			const views = page.getByRole('tablist', { name: 'Ansicht' });
			const calendar = views.getByRole('tab', { name: 'Kalender' });
			await expect(calendar).toHaveAttribute('aria-selected', 'true');
			// Arrow keys move between the tabs; Enter shows the view and puts it in the address.
			await calendar.focus();
			await page.keyboard.press('ArrowRight');
			await expect(views.getByRole('tab', { name: 'Team' })).toBeFocused();
			await expect(calendar).toHaveAttribute('aria-selected', 'true');
			await page.keyboard.press('Enter');
			await expect(views.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
			await expect(page).toHaveURL(/view=team/);
			await expect(page.getByRole('tabpanel').getByText('Offen', { exact: true }).first()).toBeVisible();
			// The period is its own switch; the team view has only the day.
			await expect(page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true })).toHaveCount(0);
			await calendar.click();
			const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
			await units.getByRole('button', { name: 'Monat' }).click();
			await expect(page).toHaveURL(/view=calendar&unit=month/);
			// Phones keep the period beside the filter disclosure.
			if (width === 390) await page.getByRole('button', { name: 'Filter', exact: true }).click();
			// Filters are chips: one's own appointments, the kinds of the workspace's modules.
			const filters = page.getByRole('group', { name: 'Filter' });
			await filters.getByRole('button', { name: 'Nur meine' }).click();
			await expect(page).toHaveURL(/mine=1/);
			await expect(filters.getByRole('button', { name: 'Einsatz' })).toHaveCount(0);
			await filters.getByRole('button', { name: 'Behandlung' }).click();
			await expect(page).toHaveURL(/hide=physio/);
			if (width === 390) {
				await page.getByRole('button', { name: 'Filter', exact: true }).click();
				await expect(page.getByText('Nur meine · Ohne Behandlung')).toBeVisible();
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			// Back later without an address, the calendar opens as it was left.
			await page.goto('/#/dashboard');
			// The hash can change before the dashboard has replaced the previous calendar.
			await expect(page.getByLabel('Kennzahlen heute', { exact: true })).toBeVisible();
			await page.goto('/#/calendar');
			await expect(
				page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true }).getByRole('button', { name: 'Monat' }),
			).toHaveAttribute('aria-pressed', 'true');
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`plans Spitex visits in the calendar's team view at ${width}px`,
		{ tag: ['@spitex', '@calendar'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.setViewportSize({ width, height: 900 });
			// An old link to the planning lands in the team view, on its day.
			await page.goto('/#/spitex?date=2026-11-24');
			await expect(page).toHaveURL(/#\/calendar\?.*view=team/);
			await expect(page.getByRole('tab', { name: 'Team' })).toHaveAttribute('aria-selected', 'true');
			await expect(page.getByText('Offene Einsätze').first()).toBeVisible();
			await expect(page.getByRole('button', { name: 'Neuer Einsatz' }).filter({ visible: true }).first()).toBeVisible();
			// The day of the plan carries over to the calendar view.
			await page.getByRole('tab', { name: 'Kalender' }).click();
			await expect(page).toHaveURL(/view=calendar/);
			// Spitex keeps its records: clients, services, time; the planning is no section of its own any more.
			await page.goto('/#/spitex/clients');
			const sections = page.getByRole('navigation', { name: 'Spitex', exact: true });
			await expect(sections.getByRole('link', { name: 'Klient:innen' })).toHaveAttribute('aria-current', 'page');
			await expect(sections.getByRole('link', { name: 'Planung' })).toHaveCount(0);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`lists the period's appointments day by day in the calendar's list view at ${width}px`,
		{ tag: '@calendar' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/calendar?view=list&unit=week');
			await expect(page.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
			// The list reads by the day, the week or the month; no time grid, no zoom.
			const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
			await expect(units.getByRole('button', { name: 'Woche' })).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByRole('grid')).toHaveCount(0);
			// Each day with its count, each appointment a row naming the person first; a row opens the appointment.
			const panel = page.getByRole('tabpanel');
			await expect(panel.getByRole('heading', { level: 3 }).first()).toContainText(/\d+ Termine?$/);
			const row = panel.getByRole('listitem').getByRole('button').first();
			await expect(row).toContainText(/\d{2}:\d{2}/);
			await row.click();
			await expect(page.getByRole('dialog')).toBeVisible();
			await page.keyboard.press('Escape');
			await units.getByRole('button', { name: 'Monat' }).click();
			await expect(page).toHaveURL(/view=list&unit=month/);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);

	test(
		`shows care staff their own visits in the calendar's grid and list at ${width}px`,
		{ tag: ['@spitex', '@calendar'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			// Without the team calendar: the list first, the grid beside it, always only the own visits.
			await page.goto('/#/calendar?date=2026-11-16');
			const views = page.getByRole('tablist', { name: 'Ansicht' });
			await expect(views.getByRole('tab')).toHaveText(['Kalender', 'Liste']);
			await expect(views.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
			await expect(page.getByRole('group', { name: 'Filter' })).toHaveCount(0);
			await views.getByRole('tab', { name: 'Kalender' }).click();
			await expect(page).toHaveURL(/view=calendar/);
			// The grid by the day or the week; the month stays with the list.
			const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
			await expect(units.getByRole('button')).toHaveText(['Tag', 'Woche']);
			await units.getByRole('button', { name: 'Woche' }).click();
			const visit = page.getByRole('grid').first().getByRole('button').first();
			await expect(visit).toBeVisible();
			// Read-only: no new visit, and a visit opens its day in the list with what to record.
			await expect(page.getByRole('button', { name: /Neuer (Termin|Einsatz)/ })).toHaveCount(0);
			await visit.dblclick();
			await expect(views.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
			await expect(page).toHaveURL(/view=list&unit=day/);
			await expect(page.getByRole('button', { name: 'Leistungen erfassen' }).first()).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`shows tasks by their due date in the calendar and on its board at ${width}px`,
		{
			tag: ['@planner', '@calendar'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			// Tasks have no time: in the month and the grid they are chips of their day, in the list rows of it.
			await page.goto('/#/calendar?view=calendar&unit=month');
			const chips = page.getByRole('tabpanel').getByRole('button', { name: /^Aufgabe:/ });
			await expect(chips.first()).toBeVisible();
			if (width === 390) await page.getByRole('button', { name: 'Filter', exact: true }).click();
			const filters = page.getByRole('group', { name: 'Filter' });
			await filters.getByRole('button', { name: 'Aufgaben' }).click();
			await expect(page).toHaveURL(/types=appointments/);
			await expect(chips).toHaveCount(0);
			await filters.getByRole('button', { name: 'Aufgaben' }).click();
			await expect(chips.first()).toBeVisible();
			// A chip opens the task in its window; the calendar stays usable behind it.
			await chips.first().click();
			const window = page.getByRole('dialog', { name: 'Details' });
			await expect(window).toBeVisible();
			await window.getByRole('button', { name: 'Schliessen' }).first().click();
			await expect(window).toHaveCount(0);
			// The planner's address is the calendar's board of tasks, with its columns and «Neue Aufgabe».
			await page.goto('/#/planner');
			await expect(page).toHaveURL(/view=board/);
			await expect(page.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');
			await expect(page.getByRole('region', { name: 'Zu erledigen' })).toBeVisible();
			await expect(page.getByRole('button', { name: 'Neue Aufgabe' }).filter({ visible: true }).first()).toBeVisible();
			await expect(page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true })).toHaveCount(0);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`sorts the period's appointments by status on the calendar's board at ${width}px`,
		{
			tag: ['@calendar'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/calendar?view=board&unit=week');
			const filters = page.getByRole('group', { name: 'Filter' });
			// One type at a time: the appointments by their status, the tasks by theirs.
			await expect(filters.getByRole('button', { name: 'Termine' })).toHaveAttribute('aria-pressed', 'true');
			await expect(filters.getByRole('button', { name: 'Aufgaben' })).toHaveAttribute('aria-pressed', 'false');
			const planned = page.getByRole('region', { name: 'Geplant' });
			const confirmed = page.getByRole('region', { name: 'Bestätigt' });
			await expect(page.getByRole('region', { name: 'Erledigt' })).toBeAttached();
			await expect(page.getByRole('region', { name: 'Abgesagt' })).toHaveCount(0);
			const card = planned.getByRole('listitem').first().getByRole('button');
			await expect(card).toContainText(/\d{2}:\d{2}/);
			const name = (await card.locator('.line-clamp-2').innerText()).trim();
			if (width > 768) {
				// Dragged into the next column, the appointment is confirmed, with «Rückgängig».
				const from = (await card.boundingBox())!;
				const to = (await confirmed.getByRole('list').boundingBox())!;
				await page.mouse.move(from.x + 20, from.y + 20);
				await page.mouse.down();
				await page.mouse.move(from.x + 40, from.y + 30, { steps: 4 });
				await page.mouse.move(to.x + to.width / 2, to.y + 10, { steps: 12 });
				await page.mouse.up();
			} else {
				// On a phone the keyboard alternative does the same.
				await card.focus();
				await page.keyboard.press('Alt+ArrowRight');
			}
			await expect(page.getByText(/nach «Bestätigt»/)).toBeVisible();
			await expect(confirmed.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible();
			await page.getByRole('button', { name: 'Rückgängig' }).click();
			await expect(planned.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible();
			// Cancelled appointments only on request; a card opens the appointment.
			await filters.getByRole('button', { name: 'Abgesagte' }).click();
			await expect(page.getByRole('region', { name: 'Abgesagt' })).toBeAttached();
			await planned.getByRole('listitem').first().getByRole('button').click();
			await expect(page.getByRole('dialog', { name: 'Termin bearbeiten' })).toBeVisible();
			await page.keyboard.press('Escape');
			// The other type: the tasks' columns.
			await filters.getByRole('button', { name: 'Aufgaben' }).click();
			await expect(page).toHaveURL(/types=tasks/);
			await expect(page.getByRole('region', { name: 'Zu erledigen' })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

test(
	"takes an open Spitex visit from the calendar's board and gives it back",
	{ tag: ['@spitex', '@calendar'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/calendar?view=board&unit=week');
		const open = page.getByRole('region', { name: 'Offen' });
		const card = open.getByRole('listitem').first().getByRole('button');
		await expect(card).toContainText('niemand zugewiesen');
		const name = (await card.locator('.line-clamp-2').innerText()).trim();
		// Out of «Offen» into the plan: whoever moves it takes the visit.
		await card.focus();
		await page.keyboard.press('Alt+ArrowRight');
		const planned = page.getByRole('region', { name: 'Geplant' });
		const taken = planned.getByRole('button', { name: new RegExp(name) }).first();
		await expect(taken).toContainText('Besi Morina');
		await expect(page.getByText(/nach «Geplant»/)).toBeVisible();
		// Back into «Offen»: the assignment goes.
		await taken.focus();
		await page.keyboard.press('Alt+ArrowLeft');
		await expect(open.getByRole('button', { name: new RegExp(name) }).first()).toContainText('niemand zugewiesen');
	},
);

test(
	"reaches the calendar's views by shortcut and search, with the other actions in «⋯»",
	{
		tag: ['@calendar', '@planner', '@shell'],
	},
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		// One entry in the navigation; the tasks' board is a view of it, reached by `g t` and by search.
		const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
		await expect(navigation.getByRole('link', { name: /^Kalender/ })).toBeVisible();
		await expect(navigation.getByRole('link', { name: /^Aufgaben/ })).toHaveCount(0);
		await page.keyboard.press('g');
		await page.keyboard.press('t');
		await expect(page).toHaveURL(/#\/calendar\?view=board&types=tasks/);
		await page.keyboard.press('g');
		await page.keyboard.press('k');
		await expect(page).toHaveURL(/#\/calendar$/);
		await page.keyboard.press('ControlOrMeta+k');
		const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
		await palette.getByRole('combobox').fill('Aufgaben');
		await palette.getByRole('option', { name: 'Aufgaben', exact: true }).click();
		await expect(page).toHaveURL(/view=board&types=tasks/);
		// One primary action; the online bookings and the other kind of «Neu» sit in «⋯» beside it.
		await page.goto('/#/calendar?view=calendar&unit=week');
		const header = page.getByRole('main');
		await expect(header.getByRole('button', { name: 'Neuer Termin' })).toBeVisible();
		await expect(header.getByRole('link', { name: /^Online-Buchung/ })).toHaveCount(0);
		await header.getByRole('button', { name: /Weitere Aktionen/ }).click();
		await expect(page.getByRole('menuitem', { name: /^Online-Buchung/ })).toBeVisible();
		await page.getByRole('menuitem', { name: 'Neue Aufgabe' }).click();
		await expect(page.getByRole('dialog', { name: 'Neue Aufgabe' })).toBeVisible();
	},
);

for (const width of [1440, 390]) {
	test(
		`keeps the sidebar quiet: the trial, theme, language and person at its foot at ${width}px`,
		{
			tag: ['@shell'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await signIn(page);
			// The trial is a note in the sidebar, no longer a band across every page.
			await expect(page.getByText(/Deine Testphase endet/)).toHaveCount(0);
			// On a phone the sidebar is the drawer behind «Mehr».
			if (width < 768) await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
			const sidebar =
				width < 768 ? page.getByRole('dialog', { name: 'Hauptnavigation' }) : page.getByRole('complementary');
			await expect(sidebar.getByText('Testphase: 9 Tage')).toBeVisible();
			await expect(sidebar.getByRole('link', { name: 'Abo wählen' })).toHaveAttribute('href', /settings\/billing/);
			// The workspace names what it is and where; the current page is marked for assistive technology too.
			await expect(sidebar.getByRole('button', { name: 'Arbeitsbereich' })).toContainText('Praxis');
			await expect(sidebar.getByRole('link', { name: 'Start' })).toHaveAttribute('aria-current', 'page');
			await expect(sidebar.getByRole('button', { name: 'Dunkel' })).toBeVisible();
			await expect(sidebar.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' })).toContainText('DE-CH');
			await expect(sidebar.getByRole('button', { name: 'Kontomenü' })).toContainText('Administrator');
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`keeps each page's head on one line, its description behind the «i» at ${width}px`,
		{
			tag: ['@shell', '@calendar'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await signIn(page);
			await page.goto('/#/contacts');
			const title = page.getByRole('heading', { level: 1, name: 'Kontakte' });
			const primary = page.getByRole('button', { name: 'Neuer Kontakt' }).filter({ visible: true }).first();
			await expect(title).toBeVisible();
			// What the page is for opens on demand; the head stays one calm line with the primary action.
			const description = page.getByText('Eine Kundenbasis für alle Module', { exact: false });
			await expect(description).toBeHidden();
			await page.getByRole('button', { name: 'Mehr zu «Kontakte»' }).click();
			await expect(description).toBeVisible();
			await page.keyboard.press('Escape');
			if (width > 768) {
				const [titleBox, primaryBox] = await Promise.all([title.boundingBox(), primary.boundingBox()]);
				expect(Math.abs(titleBox!.y + titleBox!.height / 2 - (primaryBox!.y + primaryBox!.height / 2))).toBeLessThan(8);
			}
			// The calendar's views are a segmented switch: in the head beside «Neuer Termin», across the width on a phone.
			await page.goto('/#/calendar?view=calendar&unit=week');
			const views = page.getByRole('tablist', { name: 'Ansicht' });
			await expect(views.getByRole('tab', { name: 'Kalender' })).toHaveAttribute('aria-selected', 'true');
			const viewsBox = (await views.boundingBox())!;
			const heading = (await page.getByRole('heading', { level: 1, name: 'Kalender' }).boundingBox())!;
			if (width > 768) expect(Math.abs(viewsBox.y - heading.y)).toBeLessThan(12);
			else expect(viewsBox.width).toBeGreaterThan(width - 48);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

for (const width of [1440, 390]) {
	test(
		`dresses the calendar's week like the design: week corner, today's circle, initials and tinted chips at ${width}px`,
		{
			tag: ['@calendar'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await signIn(page);
			await page.goto('/#/calendar?view=calendar&unit=week&date=2026-11-23');
			const grid = page.locator('[data-zoom]');
			await expect(grid.getByText('KW 48', { exact: true })).toBeVisible();
			await expect(grid.getByText('Aufg.', { exact: true })).toBeVisible();
			// Each block names its person by initials beside the start; the colour never stands alone.
			const block = page.getByRole('grid').first().getByRole('button').first();
			await expect(block).toContainText(/\d{2}:\d{2}\s*[A-ZÄÖÜ]{2}\b/);
			// Coloured chips are tinted with a dot when pressed; pressing again leaves a hollow ring.
			if (width === 390) await page.getByRole('button', { name: 'Filter', exact: true }).click();
			const filters = page.getByRole('group', { name: 'Filter' }).filter({ visible: true });
			const meetings = filters.getByRole('button', { name: 'Besprechung' });
			await expect(meetings).toHaveAttribute('aria-pressed', 'true');
			await meetings.click();
			await expect(meetings).toHaveAttribute('aria-pressed', 'false');
			await expect(page).toHaveURL(/hide=meeting/);
			await meetings.click();
			if (width > 768) {
				// Beside the period: the density, which sets the zoom it stands for.
				const density = page.getByRole('group', { name: 'Dichte' });
				await expect(density.getByRole('button', { name: 'Standard' })).toHaveAttribute('aria-pressed', 'true');
				await density.getByRole('button', { name: 'Komfort' }).click();
				await expect(grid).toHaveAttribute('data-zoom', '1.75');
				await density.getByRole('button', { name: 'Kompakt' }).click();
				await expect(grid).toHaveAttribute('data-zoom', '1');
				await page.reload();
				await expect(
					page.getByRole('group', { name: 'Dichte' }).getByRole('button', { name: 'Kompakt' }),
				).toHaveAttribute('aria-pressed', 'true');
			}
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

test(
	'marks open Spitex visits in the calendar orange with «Offen»',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/calendar?view=calendar&unit=week&date=2026-11-23');
		await expect(page.getByRole('grid').getByRole('button').filter({ hasText: 'Offen' }).first()).toBeVisible();
	},
);

for (const width of [1440, 390]) {
	test(
		`switches the field beside the calendar's title and keeps the view at ${width}px`,
		{
			tag: ['@calendar', '@spitex', '@shell'],
		},
		async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await signIn(page);
			await page.goto('/#/calendar?view=list&unit=week&date=2026-11-23');
			const field = page.getByRole('group', { name: 'Fachbereich' });
			await expect(field.getByRole('button', { name: 'Physio' })).toHaveAttribute('aria-pressed', 'true');
			// The other field is the person's other workspace: the switch goes there and stays in the same view.
			await field.getByRole('button', { name: 'Spitex' }).click();
			await expect(page.getByText('Du arbeitest jetzt in Stille Spitex Seeland.')).toBeVisible();
			await expect(
				page.getByRole('group', { name: 'Fachbereich' }).getByRole('button', { name: 'Spitex' }),
			).toHaveAttribute('aria-pressed', 'true');
			await expect(page).toHaveURL(/view=list&unit=week/);
			await expect(page.getByRole('tab', { name: 'Liste' })).toHaveAttribute('aria-selected', 'true');
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

test('shows no field switch to someone who works in one field', { tag: ['@calendar', '@spitex'] }, async ({ page }) => {
	await signIn(page, 'daniel.moser@spitex-seeland.ch');
	await page.goto('/#/calendar');
	await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
	await expect(page.getByRole('group', { name: 'Fachbereich' })).toHaveCount(0);
});

for (const width of [390, 1440]) {
	test(
		'follows the created card and undoes deletion in the task board at ' + width,
		{ tag: '@planner' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			await signIn(page);
			await page.goto('/#/calendar?view=board&types=tasks');
			await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).filter({ visible: true }).first().click();
			const sheet = page.getByRole('dialog', { name: 'Neue Aufgabe' });
			const title = 'Rückruf Praxis Aare';
			const save = sheet.getByRole('button', { name: 'Speichern' });
			await expect(save).toBeDisabled();
			await sheet.getByLabel('Titel', { exact: true }).fill(title);
			await sheet.getByRole('combobox', { name: 'Status' }).click();
			await page.getByRole('option', { name: 'In Arbeit' }).click();
			await expect(sheet).toContainText('Wird in «In Arbeit» erstellt.');
			await save.click();
			await expect(sheet).toBeHidden();
			const area = page.getByRole('region', { name: 'In Arbeit' });
			const card = area.getByRole('button', { name: title, exact: true });
			await expect(card).toBeInViewport({ ratio: 0.95 });
			await card.click();
			const details = page.getByRole('dialog', { name: 'Details' });
			const status = details.getByRole('combobox', { name: 'Status' });
			await expect(status).toHaveText('In Arbeit');
			if (width === 390)
				expect((await status.boundingBox())!.y).toBeLessThan(
					(await details.getByRole('heading', { name: 'Kommentare' }).boundingBox())!.y,
				);
			const changed = title + ' heute';
			await details.getByLabel('Titel', { exact: true }).fill(changed);
			await details.getByRole('button', { name: 'Speichern' }).click();
			await expect(details.getByRole('heading', { name: changed, exact: true })).toBeVisible();
			await details.getByRole('button', { name: 'Löschen' }).click();
			const confirmation = page.getByRole('dialog', { name: 'Aufgabe löschen?' });
			await expect(confirmation).toContainText(changed);
			await confirmation.getByRole('button', { name: 'Löschen' }).click();
			const updated = area.getByRole('button', { name: changed, exact: true });
			await expect(updated).toHaveCount(0);
			await page.getByRole('button', { name: 'Rückgängig', exact: true }).click();
			await expect(updated).toBeInViewport();
			await expect(card).toHaveCount(0);
		},
	);
}

for (const width of [390, 1440]) {
	test(
		'returns to contacts after confirmed deletion and restores the edited contact at ' + width,
		{ tag: '@contacts' },
		async ({ page }) => {
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			const create = page.getByRole('dialog', { name: 'Neuer Kontakt' });
			await create.getByLabel('Vorname').fill('Clara');
			await create.getByLabel('Nachname').fill('Testaare');
			await create.getByRole('button', { name: 'Speichern' }).click();
			await page.getByRole('button', { name: 'Testaare', exact: true }).click();
			const last = page.getByRole('textbox', { name: 'Nachname' });
			await last.fill('Testreuss');
			await last.press('Enter');
			const name = 'Clara Testreuss';
			await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
			await page.getByRole('button', { name: 'Weitere Aktionen', exact: true }).click();
			await page.getByRole('menuitem', { name: 'Löschen' }).click();
			const dialog = page.getByRole('dialog', { name: 'Kontakt «Clara Testreuss» löschen?' });
			await dialog.getByRole('button', { name: 'Löschen' }).click();
			await expect(page).toHaveURL(/#\/contacts$/);
			await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(0);
			const toast = page.getByRole('listitem').filter({ hasText: 'Kontakt «Clara Testreuss» gelöscht' });
			await toast.getByRole('button', { name: 'Rückgängig' }).click();
			await expect(page.getByRole('link', { name }).first()).toBeVisible();
		},
	);
}

test('opens a newly created task without discarding the board search', { tag: '@planner' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=board&types=tasks');
	const search = page.getByRole('searchbox', { name: 'Aufgaben durchsuchen' });
	await search.fill('Hygiene');
	await page.getByRole('button', { name: 'Neue Aufgabe', exact: true }).filter({ visible: true }).first().click();
	const sheet = page.getByRole('dialog', { name: 'Neue Aufgabe' });
	const title = 'Leitung anrufen';
	await sheet.getByLabel('Titel', { exact: true }).fill(title);
	await sheet.getByRole('button', { name: 'Speichern' }).click();
	await expect(sheet).toBeHidden();
	const notice = page.getByRole('listitem').filter({ hasText: 'Die aktuellen Filter blenden die neue Aufgabe aus.' });
	await notice.getByRole('button', { name: 'Öffnen' }).click();
	await expect(page.getByRole('dialog', { name: 'Details' }).getByLabel('Titel', { exact: true })).toHaveValue(title);
	await page.keyboard.press('Escape');
	await expect(search).toHaveValue('Hygiene');
	await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0);
});

for (const width of [390, 1440]) {
	test('preserves the chosen calendar date and filter at ' + width + 'px', { tag: '@calendar' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await signIn(page);
		await page.goto('/#/calendar?view=calendar&unit=month&date=2026-11-24&types=appointments');
		const date = page.locator('button[aria-current="true"]').filter({ hasText: /^24$/ });
		await expect(date).toBeVisible();
		if (width === 390) await page.getByRole('button', { name: /^24\.11\.2026 · \d+ Termine?$/ }).click();
		else await date.click();
		await expect(page).toHaveURL(/unit=day/);
		await page.getByRole('tab', { name: 'Liste', exact: true }).click();
		await expect(page).toHaveURL(/view=list/);
		await expect(page).toHaveURL(/date=2026-11-24/);
		await expect(page).toHaveURL(/types=appointments/);
		await page
			.getByRole('group', { name: 'Zeitraum' })
			.filter({ visible: true })
			.getByRole('button', { name: 'Monat' })
			.click();
		await expect(page).toHaveURL(/unit=month/);
		await expect(page).toHaveURL(/date=2026-11-24/);
		await expect(page).toHaveURL(/types=appointments/);
	});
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
