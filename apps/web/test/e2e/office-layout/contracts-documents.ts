import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function contractsDocumentsTests() {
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
			await expect(tree.getByRole('button', { name: 'Formulare', exact: true })).toHaveAttribute(
				'aria-current',
				'true',
			);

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
}
