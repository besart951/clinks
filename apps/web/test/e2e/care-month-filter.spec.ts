import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses isolated month and role fixtures on the demo.');

async function threeClients(page: Page, reader = false) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	await expect(page.getByText('Noch offen', { exact: true })).toBeVisible();
	await page.evaluate((reader: boolean) => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t: { name: string }) => t.name === 'Stille Spitex Seeland');
		const orders = db.careOrders.filter((o: { tenantId: string }) => o.tenantId === id).slice(0, 3);
		const names = ['Anna Blum', 'Bea Kurz', 'Cora Meier'];
		for (const [i, order] of orders.entries()) {
			db.parties.find((row: { id: string }) => row.id === order.partyId).displayName = names[i];
			if (i === 1)
				order.items.forEach(
					(item: { minutesPerMonth: number }) => (item.minutesPerMonth = Math.floor(290 / order.items.length)),
				);
		}
		db.visitServices = db.visitServices.filter((s: { partyId: string }) =>
			orders.some((o: { partyId: string }) => o.partyId === s.partyId),
		);
		const closed = db.careMonths.find((m: { tenantId: string }) => m.tenantId === id);
		closed.month = '2026-11-01';
		closed.partyId = orders[2].partyId;
		if (reader) {
			const user = db.users.find((row: { email: string }) => row.email === 'besi@stille.ch');
			const role = db.roles.find(
				(row: { tenantId: string; name: string }) => row.tenantId === id && row.name === 'Empfang',
			);
			db.memberships.find(
				(row: { tenantId: string; userId: string }) => row.tenantId === id && row.userId === user.id,
			).roleId = role.id;
		}
		localStorage.setItem(key, JSON.stringify(db));
	}, reader);
	await page.reload();
	await expect(page.getByText('2 von 3', { exact: true })).toBeVisible();
}

for (const width of [1440, 390]) {
	test('limits the selection to the visible open cases at ' + width, { tag: '@spitex' }, async ({ page }) => {
		await threeClients(page);
		await page.setViewportSize({ width, height: 900 });
		const option = (label: string) => page.getByRole('radio', { name: label, exact: true });
		const pick = page.getByRole('checkbox', { name: / auswählen$/ });
		const bulk = page.getByRole('button', { name: /Ausgewählte abschliessen/ });
		await pick.first().click();
		await option('Abgeschlossen').click();
		await expect(page.getByRole('link', { name: 'Cora Meier' })).toBeVisible();
		await expect(pick).toHaveCount(0);
		await option('Offen').click();
		await expect(pick).toHaveCount(2);
		const totals = page.locator('main summary').filter({ hasText: 'Gesamter Monat' });
		await expect(totals).toBeVisible();
		await totals.click();
		await expect(page.getByText('Noch offen', { exact: true })).toBeVisible();
		await totals.click();
		await expect(bulk).toBeDisabled();
		await expect(page.getByRole('link', { name: 'Cora Meier' })).toHaveCount(0);
		await pick.first().click();
		await page.getByRole('button', { name: 'Nächster Monat' }).click();
		await page.getByRole('button', { name: 'Vorheriger Monat' }).click();
		await expect(bulk).toBeDisabled();
		await page.getByRole('checkbox', { name: 'Alle offenen auswählen (2)' }).click();
		await bulk.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).not.toContainText('Cora Meier');
		await dialog.getByRole('button', { name: 'Ausgewählte abschliessen (2)' }).click();
		await expect(dialog.getByText(/Bitte eine Begründung/)).toBeVisible();
		await dialog.getByLabel('Begründung der Abweichung').fill('Entwurf verwerfen');
		await dialog.getByRole('button', { name: 'Abbrechen' }).click();
		await page.getByRole('checkbox', { name: 'Alle offenen auswählen (2)' }).click();
		await bulk.click();
		await expect(dialog.getByLabel('Begründung der Abweichung')).toHaveValue('');
		await dialog.getByLabel('Begründung der Abweichung').fill('Zusatzbesuch');
		await dialog.getByRole('button', { name: 'Ausgewählte abschliessen (2)' }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByText('Alle Fälle sind abgeschlossen.')).toBeVisible();
		await option('Alle').click();
		await page.getByRole('button', { name: 'Aktionen für Bea Kurz' }).click();
		await page.getByRole('menuitem', { name: 'Wiedereröffnen' }).click();
		await option('Offen').click();
		await expect(pick).toHaveCount(1);
		await expect(page.getByRole('link', { name: 'Bea Kurz' })).toBeVisible();
		await expect(page.getByText(/Gefiltert · 1 von 3 · CHF/)).toBeVisible();
	});
}

test('lets readers filter without closing or reopening any month', { tag: '@spitex' }, async ({ page }) => {
	await threeClients(page, true);
	const reports = page.locator('details').filter({ hasText: 'Einsätze ohne Pflegebericht' });
	await reports.locator('summary').click();
	await expect(reports.getByRole('button', { name: /Bericht erfassen/ })).toHaveCount(0);
	await reports
		.getByRole('button', { name: /Einsatz ansehen/ })
		.first()
		.click();
	await expect(page.getByRole('dialog')).toContainText('Zuständig');
	await expect(page.getByRole('dialog').getByRole('textbox')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await reports.locator('summary').click();
	const gaps = page.locator('details').filter({ hasText: 'Fehlende Leistungsnachweise' });
	await gaps.locator('summary').click();
	await expect(gaps.getByRole('listitem').first()).toBeVisible();
	await expect(gaps.getByRole('button')).toHaveCount(0);
	await gaps.locator('summary').click();
	await page.getByRole('radio', { name: 'Offen' }).click();
	await expect(page.getByText(/Gefiltert · 2 von 3/)).toBeVisible();
	await expect(page.getByRole('checkbox')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /abschliessen/ })).toHaveCount(0);
	await page.getByRole('radio', { name: 'Abgeschlossen' }).click();
	await expect(page.getByRole('link', { name: 'Cora Meier' })).toBeVisible();
	await expect(page.getByRole('button', { name: /Aktionen für/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /Sichtbare Fälle als Excel/ })).toHaveCount(0);
});

test.describe('Monthly Excel report', () => {
	test.use({ hasTouch: true });
	for (const width of [1440, 390, 320]) {
		test(
			'exports only the filtered Spitex cases without changing the closing selection at ' + width,
			{ tag: ['@spitex', '@insights'] },
			async ({ page }) => {
				await threeClients(page);
				await page.setViewportSize({ width, height: 844 });
				const exportButton = page.getByRole('button', { name: /Sichtbare Fälle als Excel/ });
				const read = async (status: string) => {
					const file = page.waitForEvent('download');
					await exportButton.click();
					const download = await file;
					expect(download.suggestedFilename()).toBe('Spitex-Leistungen-2026-11-' + status + '.xlsx');
					return (await readFile(await download.path())).toString('utf8');
				};
				const openFilter = page.getByRole('radio', { name: 'Offen', exact: true });
				await openFilter.click();
				const center = (button: typeof exportButton) =>
					button.evaluate((el) => el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2);
				expect(Math.abs((await center(openFilter)) - (await center(exportButton)))).toBeLessThan(1);
				const selected = page.getByRole('checkbox', { name: 'Anna Blum auswählen' });
				await selected.check();
				const open = await read('Offen');
				expect(open).toContain('Anna Blum');
				expect(open).toContain('Bea Kurz');
				expect(open.indexOf('Anna Blum')).toBeLessThan(open.indexOf('Bea Kurz'));
				expect(open).not.toContain('Cora Meier');
				expect(open).toContain('autoFilter ref="A1:P3"');
				await expect(selected).toBeChecked();
				await page.getByRole('radio', { name: 'Abgeschlossen', exact: true }).click();
				const closed = await read('Abgeschlossen');
				expect(closed).toContain('Cora Meier');
				expect(closed).not.toContain('Anna Blum');
				expect(closed).toContain('autoFilter ref="A1:P2"');
				await expect(page.getByText(/Gefiltert · 1 von 3/)).toBeVisible();
				await page.getByRole('button', { name: 'Nächster Monat' }).click();
				await expect(exportButton).toHaveCount(0);
			},
		);
	}
});
