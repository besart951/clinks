import { expect, test, type Page } from '@playwright/test';
import { signIn, switchAccount } from './helpers';

test.skip(
	!!process.env.VITE_API_URL,
	'Uses the populated Spitex demo workspace; the API path is in the integration test.',
);

const shots = process.env.CARE_SHOTS;

async function shot(page: Page, name: string) {
	if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test('staff record services on their visit, ticked from the order', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page, 'daniel.moser@spitex-seeland.ch');
	await page.goto('/#/visits?week=2026-11-16');
	await page.getByRole('button', { name: 'Leistungen erfassen' }).first().click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('heading', { name: 'Laut Verordnung' })).toBeVisible();
	await expect(sheet.getByText('Abgerechnet')).toBeVisible();
	await shot(page, `visit-sheet-${page.viewportSize()!.width}`);

	// An item of the order: ticked with ten minutes, unticked again.
	const item = sheet.getByRole('checkbox').first();
	const wasChecked = (await item.getAttribute('aria-checked')) === 'true';
	await item.click();
	await expect(item).toHaveAttribute('aria-checked', String(!wasChecked));
	await item.click();
	await expect(item).toHaveAttribute('aria-checked', String(wasChecked));

	// Something beyond the order: ten minutes, then five more.
	await sheet.getByLabel('Tätigkeit').fill('Sturzabklärung');
	await sheet.getByRole('button', { name: 'Leistung hinzufügen' }).click();
	const extra = sheet.getByRole('group', { name: 'Minuten für Sturzabklärung' });
	await expect(extra.locator('output')).toHaveText('10 min');
	await extra.getByRole('button', { name: '5 Minuten mehr' }).click();
	await expect(extra.locator('output')).toHaveText('15 min');
	await extra.getByRole('button', { name: '5 Minuten weniger' }).click();
	await extra.getByRole('button', { name: '5 Minuten weniger' }).click();
	await extra.getByRole('button', { name: '5 Minuten weniger' }).click();
	await expect(sheet.getByText('Sturzabklärung')).toBeHidden();
});

test('planners see the month per client and close it with a reason', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	const table = page.getByRole('region', { name: 'Leistungen pro Klientin' });
	await expect(table).toBeVisible();
	await expect(page.getByText('Zulasten Krankenkasse')).toBeVisible();
	await shot(page, `month-${page.viewportSize()!.width}`);

	// Keep the status visible alongside the amount, even when the sidebar takes up part of the tablet.
	const desktop = page.viewportSize()!;
	for (const width of [1024, 1080, 1152]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(table.getByRole('columnheader', { name: 'Status' })).toBeInViewport({ ratio: 1 });
		await expect.poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
	}
	await page.setViewportSize(desktop);

	// Hours instead of minutes; the split per category sits behind the «i».
	await expect(table.getByText(/ min$/)).toHaveCount(0);
	const row = table.getByRole('row').filter({ hasText: 'Begründung nötig' }).first();
	const name = (await row.getByRole('rowheader').textContent())!.trim();
	await row.getByRole('button', { name: `Verordnet nach Kategorie: ${name}` }).click();
	await expect(page.getByRole('tooltip')).toContainText(/Std\./);
	await page.keyboard.press('Escape');
	// No button per row: the months are picked and closed in one step.
	await expect(table.getByRole('button', { name: 'Monat abschliessen' })).toHaveCount(0);
	await row.getByRole('checkbox', { name: `${name} auswählen` }).click();
	await table.getByRole('row').filter({ hasNotText: 'Begründung nötig' }).getByRole('checkbox').first().click();
	await page.getByRole('button', { name: 'Ausgewählte abschliessen (2)' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText(name);
	await dialog.getByRole('button', { name: 'Ausgewählte abschliessen (2)' }).click();
	await expect(dialog.getByText('Bitte eine Begründung angeben', { exact: false })).toBeVisible();
	await dialog.getByLabel('Begründung der Abweichung').fill('Zusätzliche Einsätze nach Spitalaustritt');
	await dialog.getByRole('button', { name: 'Ausgewählte abschliessen (2)' }).click();
	await expect(dialog).toBeHidden();
	await expect(table.getByText('Abgeschlossen')).toHaveCount(2);
});

test('closes several months in one step on a phone, from cards', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/#/spitex/services');
	// A deviation stays together even when it wraps onto a new line.
	const cards = page.getByRole('list', { name: 'Leistungen pro Klientin' }).getByRole('listitem');
	await expect(cards.first()).toContainText(/Verordnet [\d.]+ Std\. · Erfasst [\d.]+ Std\.\s+·\s+(\+|−|ohne)/);
	const negative = cards.getByText(/^− .+%$/);
	await expect(negative.first()).toBeVisible();
	for (const width of [320, 360, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await expect
			.poll(() =>
				negative.evaluateAll((amounts) =>
					amounts.filter((el) => el.getClientRects().length > 1).map((el) => el.textContent),
				),
			)
			.toEqual([]);
	}
	await expect(page.getByRole('region', { name: 'Leistungen pro Klientin' })).toBeHidden();
	const plain = cards.filter({ hasNotText: 'Begründung nötig' }).filter({ hasNotText: 'Abgeschlossen' });
	const open = await plain.count();
	expect(open).toBeGreaterThanOrEqual(2);
	await page.getByRole('checkbox', { name: /^Alle offenen auswählen/ }).click();
	const all = await page.getByRole('checkbox', { name: / auswählen$/ }).count();
	await page.getByRole('button', { name: `Ausgewählte abschliessen (${all})` }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByLabel('Begründung der Abweichung').fill('Mehrbedarf im Monat');
	await dialog.getByRole('button', { name: `Ausgewählte abschliessen (${all})` }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('checkbox', { name: / auswählen$/ })).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('the client file shows the order and lets planners edit it', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	await page.getByRole('region', { name: 'Leistungen pro Klientin' }).getByRole('link').first().click();
	await expect(page.getByRole('heading', { name: 'Ärztliche Verordnung' })).toBeVisible();
	await expect(page.locator('[data-detail-card]').first()).toHaveAttribute('data-section', 'client.order');
	await expect(page.locator('[data-detail-card]').nth(1)).toHaveAttribute('data-section', 'client.master');
	await expect(page.locator('[data-detail-card]').nth(2)).toHaveAttribute('data-section', 'client.insurance');
	await page.getByRole('button', { name: 'Verordnung bearbeiten' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel('Diagnosen').fill('Herzinsuffizienz, Hypertonie');
	await sheet.getByLabel('Gültig bis').fill('2026-11-24');
	await shot(page, `order-${page.viewportSize()!.width}`);
	await sheet.getByRole('button', { name: 'Verordnung speichern' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByText('Herzinsuffizienz, Hypertonie')).toBeVisible();
	const card = page.locator('[data-section="client.order"]');
	await expect(card.getByText('Noch 1 Tag', { exact: true })).toBeVisible();
	await expect(card).toContainText('24.11.2026');
	// The tenant reaches midnight while the browser's UTC date is still November 23.
	await page.clock.fastForward(14 * 60 * 60 * 1000 + 5000);
	await expect(card.getByText('Heute letzter gültiger Tag')).toBeVisible();
	await page.clock.fastForward(24 * 60 * 60 * 1000);
	await expect(card.getByText('Abgelaufen')).toBeVisible();
	await expect(card.getByRole('button', { name: 'Verordnung erfassen' })).toBeVisible();
});

test(
	'read-only client files show future and expired orders without editor controls',
	{ tag: '@spitex' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex/services');
		await page.getByRole('region', { name: 'Leistungen pro Klientin' }).getByRole('link').first().click();
		const card = page.locator('[data-section="client.order"]');
		await expect(card.getByRole('button', { name: 'Verordnung bearbeiten' })).toBeVisible();
		await page.evaluate(() => {
			const key = 'clinks.workspace.database.v2';
			const db = JSON.parse(localStorage.getItem(key)!);
			const partyId = location.hash.split('/').at(-1);
			const order = db.careOrders.find((row: { partyId: string }) => row.partyId === partyId);
			order.validFrom = '2026-11-27';
			order.validUntil = '2026-11-30';
			const user = db.users.find((row: { email: string }) => row.email === 'besi@stille.ch');
			const reader = db.roles.find(
				(row: { tenantId: string; name: string }) => row.tenantId === order.tenantId && row.name === 'Empfang',
			);
			db.memberships.find(
				(row: { tenantId: string; userId: string }) => row.tenantId === order.tenantId && row.userId === user.id,
			).roleId = reader.id;
			localStorage.setItem(key, JSON.stringify(db));
		});
		await page.reload();
		await expect(card).toContainText('Gültig ab 27.11.2026');
		await expect(card.getByRole('button', { name: /Verordnung (bearbeiten|erfassen)/ })).toHaveCount(0);
		await page.clock.fastForward(8 * 24 * 60 * 60 * 1000);
		await expect(card.getByText('Abgelaufen')).toBeVisible();
		await expect(card.getByRole('button', { name: /Verordnung (bearbeiten|erfassen)/ })).toHaveCount(0);
	},
);

test(
	'checks the current role when opening services immediately after changing workspaces',
	{ tag: ['@spitex', '@shell', '@auth'] },
	async ({ page }) => {
		await signIn(page);
		const workspace = page.getByRole('button', { name: 'Arbeitsbereich' });
		const role = page.getByRole('button', { name: 'Kontomenü' });
		const table = page.getByRole('region', { name: 'Leistungen pro Klientin' });
		const denied = page.getByText('Kein Zugriff', { exact: true });
		for (let attempt = 0; attempt < 2; attempt++) {
			await page.getByRole('link', { name: 'Einstellungen', exact: true }).click();
			await page.getByRole('link', { name: 'Rollen & Rechte' }).click();
			await workspace.click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page
				.getByRole('navigation', { name: 'Hauptnavigation' })
				.getByRole('link', { name: /^Spitex/ })
				.click();
			await page.getByRole('link', { name: 'Leistungen', exact: true }).click();
			await expect(workspace).toContainText('Stille Spitex Seeland');
			await expect(role).toContainText('Administrator');
			await expect(table.or(denied)).toBeVisible();
			await expect(table).toBeVisible();
			await expect(denied).toHaveCount(0);
			await workspace.click();
			await page.getByRole('menuitem', { name: 'Stille Physio', exact: true }).click();
			await expect(page).toHaveURL(/dashboard/);
			await expect(table).toHaveCount(0);
		}
		await switchAccount(page, 'daniel.moser@spitex-seeland.ch');
		await page.goto('/#/spitex/services');
		await expect(workspace).toContainText('Stille Spitex Seeland');
		await expect(denied).toBeVisible();
		const info = page.locator('main details').filter({ hasText: 'Details zur Zugriffsprüfung' });
		await info.locator('summary').click();
		await expect(info).toContainText('Stille Spitex Seeland');
		await expect(info).toContainText(/Rolle · .+/);
		await expect(info).not.toContainText('Administrator');
		await expect(info.locator('time')).toBeVisible();
		await expect(table).toHaveCount(0);
	},
);

test('checks each service day, including visits without coverage', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	const table = page.getByRole('region', { name: 'Leistungen pro Klientin' });
	await expect(table).toBeVisible();
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t: { name: string }) => t.name === 'Stille Spitex Seeland');
		const people = ['Aline Baumann', 'Bruno Keller', 'Clara Frei'];
		const orders = db.careOrders.filter((o: { tenantId: string }) => o.tenantId === id).slice(0, 3);
		for (const [index, order] of orders.entries()) {
			db.parties.find((p: { id: string }) => p.id === order.partyId).displayName = people[index];
			const services = db.visitServices.filter((s: { partyId: string }) => s.partyId === order.partyId);
			db.visitServices = db.visitServices.filter((s: { partyId: string }) => s.partyId !== order.partyId);
			const active = index !== 1;
			order.validFrom = active ? '2026-11-10' : '2026-12-01';
			order.validUntil = active ? '2026-11-20' : '2026-12-31';
			order.items = [{ id: 'med', category: 'b', activity: 'Medikamente', minutesPerMonth: 60 }];
			for (const [n, service] of services.slice(0, index === 2 ? 2 : 1).entries()) {
				const visit = db.appointments.find((a: { id: string }) => a.id === service.appointmentId);
				visit.start = n ? '2026-11-21T09:00:00Z' : '2026-11-15T09:00:00Z';
				visit.end = n ? '2026-11-21T09:20:00Z' : '2026-11-15T09:20:00Z';
				db.visitServices.push({
					...service,
					category: 'b',
					activity: 'Medikamente',
					minutes: 20,
					outsideOrder: !active || n > 0,
				});
			}
		}
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	const client = (name: string) =>
		table.locator('tr:visible,li:visible').filter({ has: page.getByRole('link', { name }) });
	await expect(client('Aline Baumann')).toContainText('Offen');
	await expect(client('Bruno Keller')).toContainText('Ohne Verordnung');
	await expect(client('Clara Frei')).toContainText('Ohne Verordnung bei 1 von 2 Einsätzen');
});
