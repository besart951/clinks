import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.use({ timezoneId: 'Europe/Zurich' });
test.skip(!!process.env.VITE_API_URL, 'Uses isolated appointments and role changes in the demo.');
const tag = ['@spitex', '@shell', '@finance'];

async function openOffice(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	const fixture = await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!;
		const visits = db.appointments.filter((a) => a.kind === 'spitex' && a.tenantId === id && a.partyId);
		const invoice = db.invoices.find((i) => i.tenantId === id)!;
		for (const visit of visits) if (visit.status === 'done') visit.status = 'planned';
		for (const [index, visit] of visits.slice(0, 5).entries()) {
			visit.start = '2026-11-1' + (index + 1) + 'T07:00:00Z';
			visit.end = '2026-11-1' + (index + 1) + 'T07:30:00Z';
			visit.partyId = visits[0].partyId;
			visit.status = index === 2 ? 'cancelled' : index === 3 ? 'planned' : 'done';
			visit.billedInvoiceId = index === 4 ? invoice.id : null;
		}
		const sample = db.visitServices.find((s) => s.tenantId === id)!;
		db.visitServices = db.visitServices.filter(
			(s) => s.appointmentId !== visits[0].id && s.appointmentId !== visits[1].id,
		);
		for (const [index, activity] of ['Pflege', 'Beratung', 'Kontrolle'].entries()) {
			db.visitServices.push({
				...sample,
				id: ('019acaa0-7bb9-7c41-b6aa-e28aabfa40b' + index) as typeof sample.id,
				appointmentId: visits[0].id,
				partyId: visits[0].partyId!,
				minutes: 10,
				activity,
			});
		}
		localStorage.setItem(key, JSON.stringify(db));
		return {
			first: visits[0].id,
			second: visits[1].id,
			invoice: invoice.id,
			invoices: db.invoices.length,
			tenantId: id,
		};
	});
	await page.reload();
	const group = page
		.locator('details')
		.filter({ has: page.locator('summary').filter({ hasText: 'Noch zu verrechnen' }) });
	await expect(group).toHaveCount(1);
	await expect(group.locator('summary')).toContainText('2 Einsätze');
	return { group, fixture };
}

for (const width of [1440, 390]) {
	test(
		`opens two completed visits from a single hint without creating an invoice at ${width}`,
		{ tag },
		async ({ page }) => {
			const { group, fixture } = await openOffice(page);
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			await group.locator('summary').press('Enter');
			const links = group.getByRole('list').getByRole('link');
			await expect(links).toHaveCount(2);
			await expect(links.first()).toHaveAttribute('href', new RegExp('appointment=' + fixture.first));
			await expect(links.last()).toHaveAttribute('href', new RegExp('appointment=' + fixture.second));
			expect(await group.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
			await links.first().click();
			await expect(page.getByRole('dialog', { name: 'Termin bearbeiten' })).toBeVisible();
			expect(
				await page.evaluate(() => JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!).invoices.length),
			).toBe(fixture.invoices);
		},
	);
}

test('updates the count after a link and unlink and hides it across tenants and roles', { tag }, async ({ page }) => {
	const { group, fixture } = await openOffice(page);
	for (const linked of [true, false]) {
		await page.evaluate(
			({ fixture, linked }) => {
				const key = 'clinks.workspace.database.v2';
				const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
				db.appointments.find((v) => v.id === fixture.first)!.billedInvoiceId = linked ? fixture.invoice : null;
				localStorage.setItem(key, JSON.stringify(db));
			},
			{ fixture, linked },
		);
		await page.reload();
		await expect(group.locator('summary')).toContainText(linked ? '1 Einsatz' : '2 Einsätze');
	}
	for (const tenant of ['Stille Physio', 'Stille Spitex Seeland']) {
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: tenant, exact: true }).click();
		await expect(page.getByText(tenant, { exact: true }).first()).toBeVisible();
		await expect(group).toHaveCount(tenant === 'Stille Physio' ? 0 : 1);
	}
	await page.evaluate((tenantId) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const role = db.roles.find((r) => r.tenantId === tenantId && r.name === 'Empfang')!;
		role.permissions = role.permissions.filter((p) => p !== 'finance.read');
		const me = db.users.find((u) => u.email === 'besi@stille.ch')!;
		db.memberships.find((m) => m.userId === me.id && m.tenantId === tenantId)!.roleId = role.id;
		localStorage.setItem(key, JSON.stringify(db));
	}, fixture.tenantId);
	await page.reload();
	await expect(page.getByRole('heading', { name: /Guten Morgen/ })).toBeVisible();
	await expect(page.getByRole('heading', { name: /Heute/ }).first()).toBeVisible();
	await expect(group).toHaveCount(0);
	await expect(page.getByText(/Noch zu verrechnen/)).toHaveCount(0);
});

for (const width of [1440, 390, 320]) {
	test(
		`reviews a visit before saving, reserves it once and links to the draft at ${width}`,
		{ tag: [...tag, '@insights'] },
		async ({ page }) => {
			const { group, fixture } = await openOffice(page);
			await page.setViewportSize({ width, height: width === 320 ? 640 : width === 390 ? 844 : 900 });
			const pending = page.getByRole('main').getByRole('link', { name: /^Noch nicht verrechnet · / });
			await page.goto('/#/insights');
			await expect(pending.locator('..')).toHaveText('2 Termine');
			await page.goto('/#/dashboard');
			await group.locator('summary').click();
			await group.getByRole('link', { name: 'Einsätze prüfen' }).click();
			await expect(page).toHaveURL(/visits=1/);
			const path = page.url();
			const view = page.getByRole('main');
			await expect(view.getByText('Abrechenbar · 1 Einsatz · 30 Min.')).toBeVisible();
			const from = view.getByLabel('Von', { exact: true });
			const until = view.getByLabel('Bis', { exact: true });
			// At the narrowest size a two-column filter would clip the native input's year.
			const first = (await from.boundingBox())!;
			const last = (await until.boundingBox())!;
			if (width === 320) expect(last.y).toBeGreaterThanOrEqual(first.y + first.height);
			else expect(last.y).toBeCloseTo(first.y, 0);
			await expect(view.getByText(/Leistungsnachweis fehlt/)).toBeVisible();
			await expect(view.getByText(/Bereits zugeordnet/)).toBeVisible();
			await expect(view.getByRole('checkbox')).toHaveCount(1);
			await view.getByRole('button', { name: 'Wie entstehen Minuten und Preis?' }).click();
			await expect(page.getByText(/Der geschätzte Preis/)).toBeVisible();
			await page.keyboard.press('Escape');
			await from.fill('2026-11-12');
			await expect(view.getByRole('checkbox')).toHaveCount(0);
			await from.fill('');
			await expect(view.getByRole('checkbox')).toHaveCount(1);
			const select = async () => {
				await view.getByRole('checkbox').click();
				await view.getByRole('button', { name: 'Entwurf prüfen (1)' }).click();
				await expect(view.getByRole('heading', { name: 'Neuer Entwurf' })).toBeVisible();
			};
			await select();
			await page.goto('/#/dashboard');
			await expect(group.locator('summary')).toContainText('2 Einsätze');
			expect(
				await page.evaluate(() => JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!).invoices.length),
			).toBe(fixture.invoices);
			await page.goto(path);
			await select();
			await view.getByRole('button', { name: width < 768 ? 'Entwurf' : 'Als Entwurf speichern', exact: true }).click();
			await expect(page).toHaveURL(/#\/finance\/invoices\/[a-f0-9-]+$/);
			const id = page.url().split('/').at(-1);
			const saved = await page.evaluate(
				(id) =>
					(JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!) as Snapshot).invoices.find(
						(row) => row.id === id,
					),
				id,
			);
			expect(saved).toMatchObject({ status: 'draft', appointmentIds: [fixture.first] });
			expect(saved?.lines).toHaveLength(1);
			await page.goto(path);
			await expect(view.locator(`a[href="#/finance/invoices/${id}"]`)).toContainText('Entwurf');
			await expect(view.getByRole('checkbox')).toHaveCount(0);
			await page.goto('/#/dashboard');
			await expect(group.locator('summary')).toContainText('1 Einsatz');
			await page.goto('/#/insights');
			await expect(pending.locator('..')).toHaveText('1 Termin');
			await pending.click();
			await expect(view.locator('a[href*="appointment=' + fixture.second + '"]')).toHaveCount(1);
			await expect(view.locator('a[href*="appointment=' + fixture.first + '"]')).toHaveCount(0);
		},
	);
}
