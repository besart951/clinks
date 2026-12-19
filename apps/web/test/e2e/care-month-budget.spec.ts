import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses the demo ledger on an isolated device.');

async function loadMonth(page: Page, usage = { allowance: 120, recorded: [90, 135, 30] }) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/services');
	await expect(page.getByText('Noch offen', { exact: true })).toBeVisible();
	await page.evaluate(({ allowance, recorded }) => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t: { name: string }) => t.name === 'Stille Spitex Seeland');
		const orders = db.careOrders.filter((o: { tenantId: string }) => o.tenantId === id).slice(0, 3);
		const services = db.visitServices;
		db.visitServices = services.filter((s: { tenantId: string }) => s.tenantId !== id);
		for (const [i, order] of orders.entries()) {
			db.parties.find((p: { id: string }) => p.id === order.partyId).displayName = [
				'Anna Bühler',
				'Bruno Keller',
				'Clara Frei',
			][i];
			order.validFrom = i === 2 ? '2026-12-01' : '2026-11-01';
			order.validUntil = '2026-12-31';
			order.items = [{ id: 'b', category: 'b', activity: 'Behandlung', minutesPerMonth: allowance }];
			if (i === 1) order.items.push({ id: 'a', category: 'a', activity: 'Beratung', minutesPerMonth: allowance });
			const service = services.find((s: { partyId: string }) => s.partyId === order.partyId);
			const visit = db.appointments.find((a: { id: string }) => a.id === service.appointmentId);
			visit.start = '2026-11-16T09:00:00Z';
			visit.end = '2026-11-16T11:30:00Z';
			db.visitServices.push({
				...service,
				category: 'b',
				activity: 'Behandlung',
				minutes: recorded[i],
				outsideOrder: i === 2,
			});
		}
		const closed = db.careMonths.find((m: { tenantId: string }) => m.tenantId === id);
		closed.month = '2026-11-01';
		closed.partyId = orders[1].partyId;
		localStorage.setItem(key, JSON.stringify(db));
	}, usage);
	await page.reload();
}

for (const width of [1440, 390]) {
	test(
		'separates the category overrun from the available monthly minutes at ' + width,
		{ tag: '@spitex' },
		async ({ page }) => {
			await loadMonth(page);
			const button = (client: string) => page.getByRole('button', { name: new RegExp('KLV-Minuten für ' + client) });
			const details = page.locator('dl[aria-label^="KLV-Minuten für"]:visible');
			await page.setViewportSize({ width, height: 900 });
			await expect(button('Anna')).toContainText('30 Min. übrig');
			const over = button('Bruno');
			// The same column for the disclosure, even when the closed month has no checkbox.
			const chevronX = (name: string) =>
				button(name)
					.locator('svg')
					.evaluate((icon) => icon.getBoundingClientRect().left);
			await expect.poll(async () => Math.abs((await chevronX('Anna')) - (await chevronX('Bruno')))).toBeLessThan(1);

			await expect(over).toContainText('105 Min. übrig');
			await expect(over).toContainText('B · 15 Min. über Soll');
			await over.press('Enter');
			await expect(over).toHaveAttribute('aria-expanded', 'true');
			await expect(details).toContainText('135 von 120 Min.');
			await expect(details.getByRole('progressbar', { name: /Untersuchung und Behandlung/ })).toHaveAttribute(
				'aria-valuetext',
				'135 von 120 Min. · 112.5 %',
			);
			await expect(details).toContainText('15 Min. über Soll');
			await expect(details).toContainText('Kein Soll');
			await page.getByRole('button', { name: 'Aktionen für Bruno Keller' }).click();
			await page.getByRole('menuitem', { name: 'Wiedereröffnen' }).click();
			await expect(page.getByRole('checkbox', { name: 'Bruno Keller auswählen' })).toBeVisible();
			await expect(details).toContainText('15 Min. über Soll');
			await button('Clara').click();
			await expect(details).toContainText('30 Min. erfasst');
			await expect(details).not.toContainText('Kein Soll');
			await expect(page.getByText('Ohne Verordnung', { exact: true }).filter({ visible: true })).toHaveCount(1);
			await expect(details).not.toContainText('übrig');
			await page.getByRole('button', { name: 'Nächster Monat' }).click();
			await expect(button('Anna')).toHaveCount(0);
			await page.getByRole('button', { name: 'Vorheriger Monat' }).click();
			await expect(over).toHaveAttribute('aria-expanded', 'false');
			await expect(over).toContainText('105 Min. übrig');
		},
	);
}

for (const [width, minutes] of [
	[1440, 75],
	[1024, 75],
	[390, 100],
	[320, 75],
] as const)
	test('reports uncapped KLV consumption with a bounded bar at ' + width, { tag: '@spitex' }, async ({ page }) => {
		await loadMonth(page, { allowance: 100, recorded: [minutes, 125, 30] });
		const open = (client: string) =>
			page.getByRole('button', { name: new RegExp('KLV-Minuten für ' + client) }).click();
		const details = page.locator('dl[aria-label^="KLV-Minuten für"]:visible');

		await page.setViewportSize({ width, height: 844 });
		await open('Bruno');
		const bars = details.getByRole('progressbar');
		await expect(bars).toHaveCount(2);
		// Reserve a common percentage column so full and empty scales end at the same point.
		const widths = await bars.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
		expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1);
		const zero = details.getByRole('progressbar', { name: /Abklärung und Beratung/ });
		await expect(zero).toHaveAttribute('aria-valuenow', '0');
		await expect(zero).toHaveAttribute('aria-valuetext', '0 von 100 Min. · 0 %');
		const extra = details.getByRole('progressbar', { name: /Untersuchung und Behandlung/ });
		await expect(extra).toHaveAttribute('aria-valuemax', '100');
		await expect(extra).toHaveAttribute('aria-valuenow', '100');
		await expect(extra).toHaveAttribute('aria-valuetext', '125 von 100 Min. · 125 %');
		await expect(details.getByText('125 %', { exact: true })).toBeVisible();
		if (width === 1024) {
			const table = page.getByRole('region', { name: 'Leistungen pro Klientin' });
			await expect(table.getByRole('columnheader', { name: 'Status' })).toBeInViewport({ ratio: 1 });
			expect(await table.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
		}
		await expect(details).toContainText('25 Min. über Soll');
		await expect(details).toContainText('Kein Soll');
		expect(
			await extra.evaluate(
				(bar) => bar.scrollWidth <= bar.clientWidth && document.documentElement.scrollWidth <= innerWidth,
			),
		).toBe(true);
		await open('Anna');
		await expect(bars).toHaveAttribute('aria-valuetext', minutes + ' von 100 Min. · ' + minutes + ' %');
		await open('Clara');
		await expect(details).toContainText('30 Min. erfasst');
		await expect(bars).toHaveCount(0);
		await expect(details).not.toContainText('%');
	});

for (const width of [1440, 390]) {
	test('shows only the highest active warning per person at ' + width, { tag: '@spitex' }, async ({ page }) => {
		await loadMonth(page, { allowance: 100, recorded: [80, 95, 30] });
		await page.setViewportSize({ width, height: 850 });
		const row = (name: string) => page.getByRole('button', { name: new RegExp('KLV-Minuten für ' + name) });
		const detail = page.locator('dl[aria-label^="KLV-Minuten für"]:visible');
		await expect(row('Anna')).toContainText('B · 80 % erreicht');
		const active = row('Bruno');
		await expect(active).toContainText('105 Min. übrig');
		await expect(active).toContainText('B · 90 % erreicht');
		await expect(active).not.toContainText('80 %');
		await active.press('Enter');
		await expect(detail).toContainText('Fast ausgeschöpft');
		await expect(detail).toContainText('5 Min. übrig');
		await expect(detail.getByRole('progressbar', { name: /Untersuchung/ })).toHaveAttribute('aria-valuenow', '95');
		await expect(row('Clara')).not.toContainText('%');
		await page.getByRole('button', { name: 'Nächster Monat' }).click();
		await expect(active).toHaveCount(0);
		await page.getByRole('button', { name: 'Vorheriger Monat' }).click();
		await expect(active.getByText(/90 % erreicht/)).toHaveCount(1);
		await expect(active).toHaveAttribute('aria-expanded', 'false');
	});
}
test(
	'distinguishes the last minute from exact exhaustion and a missing order',
	{ tag: '@spitex' },
	async ({ page }) => {
		await loadMonth(page, { allowance: 100, recorded: [75, 100, 110] });
		const row = (name: string) => page.getByRole('button', { name: new RegExp('KLV-Minuten für ' + name) });
		await expect(row('Anna')).toContainText('25 Min. übrig');
		await expect(row('Anna')).not.toContainText('%');
		await expect(row('Bruno')).toContainText('B · Ausgeschöpft');
		await expect(row('Clara')).not.toContainText('über Soll');
		await expect(row('Clara')).not.toContainText('%');
	},
);

test(
	'uses recorded minutes even if the displayed percentage rounds to a threshold',
	{ tag: '@spitex' },
	async ({ page }) => {
		await loadMonth(page, { allowance: 20001, recorded: [16000, 18000, 25] });
		const row = (name: string) => page.getByRole('button', { name: new RegExp('KLV-Minuten für ' + name) });
		await expect(row('Anna')).toContainText('4001 Min. übrig');
		await expect(row('Anna')).not.toContainText('80 % erreicht');
		await expect(row('Bruno')).toContainText('B · 80 % erreicht');
		await expect(row('Bruno')).not.toContainText('90 % erreicht');
		await row('Anna').click();
		const detail = page.locator('dl[aria-label^="KLV-Minuten für"]:visible');
		await expect(detail.getByText('80 %', { exact: true })).toBeVisible();
		await expect(detail).not.toContainText('Knapp');
	},
);
