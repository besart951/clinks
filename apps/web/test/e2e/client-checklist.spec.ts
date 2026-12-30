import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses explicit visit days and gaps in a demo file.');
const tag = ['@contacts', '@spitex'];
async function openFile(page: Page, mode: 'two' | 'all' | 'complete') {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/clients');
	await expect(page.getByRole('button', { name: /^Ohne nächsten Einsatz/ })).toBeVisible();
	const person = await page.evaluate((mode: 'two' | 'all' | 'complete') => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!;
		const f = db.clientFacets.find((f) => f.tenantId === id)!;
		const { partyId } = f;
		db.parties.find((p) => p.id === partyId)!.displayName = 'Livia Bernet';
		Object.assign(
			db.partyPeople.find((p) => p.partyId === partyId)!,
			{ firstName: 'Livia', lastName: 'Bernet', birthday: mode === 'all' ? null : '1976-02-10' },
		);
		f.billingMode = mode === 'all' ? 'tiers_payant' : 'tiers_garant';
		f.insuranceNumber = mode === 'complete' ? 'DEMO-123' : '';
		const payer = db.partyLinks.find((l) => l.tenantId === id && l.kind === 'insurer')!;
		db.partyLinks = db.partyLinks.filter((l) => l.partyId !== partyId);
		if (mode === 'all')
			db.partyLinks.push({
				...payer,
				id: '019e0c44-1890-7262-825c-8e2c6bb22ca6' as typeof payer.id,
				partyId,
				role: 'client',
				kind: 'payer',
			});
		for (const address of db.partyAddresses.filter((a) => a.partyId === partyId))
			Object.assign(address, { street: mode === 'all' ? '' : 'Birkenweg', zip: '2502', city: 'Biel' });
		if (mode !== 'complete') db.partyContactPoints = db.partyContactPoints.filter((p) => p.partyId !== partyId);
		const visit = db.appointments.find((v) => v.tenantId === id && v.kind === 'spitex')!;
		db.appointments = db.appointments.filter((v) => v.partyId !== partyId && v.id !== visit.id);
		db.appointments.push({
			...visit,
			partyId,
			start: '2026-11-24T08:15:00Z',
			end: '2026-11-24T09:00:00Z',
			status: 'planned',
			service: mode === 'all' ? 'basic_care' : 'support',
		});
		db.careOrders = db.careOrders.filter((o) => o.partyId !== partyId);
		localStorage.setItem(key, JSON.stringify(db));
		localStorage.setItem(
			'clinks.workspace.sections',
			JSON.stringify({
				'client.master': false,
				'client.insurance': false,
				'client.links': false,
				'client.order': false,
			}),
		);
		return partyId;
	}, mode);
	await page.reload();
	await expect(page.getByRole('button', { name: /^Ohne nächsten Einsatz/ })).toBeVisible();
	await page.goto('/#/spitex/clients/' + person);
	await expect(page.getByRole('heading', { name: 'Livia Bernet' }).first()).toBeVisible();
	return page.getByRole('region', { name: 'Akte ergänzen' });
}
async function follow(page: Page, label: string, id: string) {
	const card = page.getByRole('region', { name: 'Akte ergänzen' });
	await card.getByRole('button', { name: label, exact: true }).press('Enter');
	const section = page.locator('[data-section="client.' + id + '"]');
	const button = section.locator('[data-section-heading] button[aria-expanded]').first();
	await expect(button).toBeFocused();
	await expect(button).toHaveAttribute('aria-expanded', 'true');
	await expect(button).toBeInViewport();
	return section;
}
for (const width of [1440, 390, 320]) {
	test(
		'guides two gaps to their cards without requiring an order for support at ' + width,
		{ tag },
		async ({ page }) => {
			const card = await openFile(page, 'two');
			await page.setViewportSize({ width, height: 844 });
			await expect(card.getByRole('button')).toHaveCount(2);
			const bar = card.getByRole('progressbar', { name: 'Akte ergänzen' });
			if (width === 320) await expect(bar).toHaveCount(0);
			else {
				await expect(bar).toHaveAttribute('aria-valuemax', '6');
				await expect(bar).toHaveAttribute('aria-valuenow', '4');
			}
			await expect(card.getByText('4 von 6 erfasst')).toBeVisible();

			await follow(page, 'Telefon oder E-Mail', 'master');
			const section = await follow(page, 'Versichertennummer', 'insurance');
			const field = section.locator('[data-inline-field="insuranceNumber"]');
			await field.locator('button[data-inline-start]').first().click();
			await field.getByRole('textbox').fill('DEMO-987');
			await field.getByRole('textbox').press('Tab');
			await expect(card.getByRole('button')).toHaveCount(1);
			await expect(card).not.toContainText('DEMO-987');
			await expect(card.getByText('5 von 6 erfasst')).toBeVisible();
			if (width > 320) await expect(bar).toHaveAttribute('aria-valuenow', '5');
			const master = await follow(page, 'Telefon oder E-Mail', 'master');
			const phone = master.locator('[data-inline-field="email"]');
			await phone.locator('button[data-inline-start]').first().click();
			await phone.getByRole('textbox').fill('livia@example.ch');
			await phone.getByRole('textbox').press('Tab');
			await expect(master.getByText('livia@example.ch')).toBeVisible();
			await expect(card).toHaveCount(0);
		},
	);
}
test(
	'links an uncovered care day, address, birthday and insurer, with just a payer on file',
	{ tag },
	async ({ page }) => {
		const card = await openFile(page, 'all');
		await expect(card).toContainText('2 von 8 erfasst');
		await expect(card.getByRole('button')).toHaveCount(6);
		await follow(page, 'Krankenkasse', 'links');
		await follow(page, 'Verordnung für 24.11.2026', 'order');
		await follow(page, 'Adresse', 'master');
		await follow(page, 'Geburtsdatum', 'master');
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
	},
);
test('keeps an already complete file compact', { tag }, async ({ page }) => {
	const card = await openFile(page, 'complete');
	await expect(page.locator('[data-section="client.order"]')).toBeVisible();
	await expect(page.locator('[data-section="client.links"]')).toBeVisible();
	await expect(card).toHaveCount(0);
});

test(
	'keeps the last checklist target focused and visible while the previous card expands',
	{ tag },
	async ({ page }) => {
		const card = await openFile(page, 'two');
		await page.setViewportSize({ width: 320, height: 490 });
		const master = card.getByRole('button', { name: 'Telefon oder E-Mail', exact: true });
		const insurance = card.getByRole('button', { name: 'Versichertennummer', exact: true });
		await master.press('Enter');
		await insurance.press('Enter');
		const heading = page
			.locator('[data-section="client.insurance"] [data-section-heading] button[aria-expanded]')
			.first();
		await expect(heading).toBeFocused();
		await page.locator('[data-section="client.master"]').evaluate(async (section) => {
			await Promise.allSettled(section.getAnimations({ subtree: true }).map((animation) => animation.finished));
		});
		await expect(heading).toBeFocused();
		await expect(heading).toBeInViewport({ ratio: 1 });
	},
);
