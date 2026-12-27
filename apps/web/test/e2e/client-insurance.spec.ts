import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database.ts';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses an isolated directory with known insurance links.');

async function clients(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/clients');
	await expect(page.getByRole('button', { name: /^Ohne nächsten Einsatz/ })).toBeVisible();
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!;
		const clients = db.clientFacets.filter((f) => f.tenantId === id).slice(0, 6);
		const ids = clients.map((f) => f.partyId);
		const insurer = db.partyLinks.find((l) => l.tenantId === id && l.kind === 'insurer')!;
		db.partyLinks = db.partyLinks.filter((l) => l.tenantId !== id || !ids.includes(l.partyId));
		for (const role of db.partyRoles.filter((r) => r.tenantId === id && r.role === 'client'))
			role.status = ids.includes(role.partyId) ? 'active' : 'ended';
		clients.forEach((f, i) => {
			const name = ['Mia Sommer', 'Dana Früh', 'Luca Berg', 'Nora Beispiel', 'Ruth Braun', 'Hans Frei'][i];
			const [firstName, lastName] = name.split(' ');
			db.parties.find((p) => p.id === f.partyId)!.displayName = name;
			Object.assign(
				db.partyPeople.find((p) => p.partyId === f.partyId)!,
				{ firstName, lastName },
			);
			f.billingMode = ([null, 'tiers_payant', 'tiers_garant', 'tiers_payant', 'tiers_garant', 'tiers_payant'] as const)[
				i
			];
			f.insuranceNumber = [0, 2, 3].includes(i) ? '  ' : 'TEST-4477';
			if (i === 1 || i === 5)
				db.partyLinks.push({
					...insurer,
					kind: i === 1 ? 'payer' : 'insurer',
					id: (i === 1
						? '019e0c44-1890-7262-825c-8e2c6bb22cac'
						: '019e0c44-1890-7262-825c-8e2c6bb22cab') as typeof insurer.id,
					role: 'client',
					partyId: f.partyId,
				});
		});
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	await expect(page.getByText('Mia Sommer', { exact: true })).toBeVisible();
}

for (const width of [1440, 390]) {
	test(
		'filters insurance gaps, follows the right card and resumes after a correction at ' + width,
		{ tag: ['@spitex', '@contacts'] },
		async ({ page }) => {
			await clients(page);
			await page.setViewportSize({ width, height: 844 });
			if (width === 390) await page.getByRole('button', { name: 'Karten', exact: true }).click();
			const main = page.getByRole('main');
			const query = main.getByRole('searchbox');
			await page
				.getByRole('button', { name: /^Filter(,|$)/ })
				.first()
				.click();
			await page.getByRole('checkbox', { name: 'Fehlende Versicherungsangaben' }).click();
			if (width === 390) await page.getByRole('button', { name: 'Fertig', exact: true }).click();
			else await page.keyboard.press('Escape');
			await expect(main).toContainText('Fehlende Versicherungsangaben · 4');
			await expect(main).not.toContainText('TEST-4477');
			await expect(main).not.toContainText('Ruth Braun');
			await expect(main).not.toContainText('Hans Frei');
			await expect(main.getByRole('link', { name: /bei Nora Beispiel öffnen/ })).toHaveCount(2);
			await expect(main.getByRole('link', { name: /bei Mia Sommer öffnen/ })).toHaveCount(2);
			await query.fill('Dana');
			await main.getByRole('link', { name: 'Krankenkasse bei Dana Früh öffnen' }).press('Enter');
			const card = main.locator('[data-section="client.links"] button[aria-controls]').first();
			await expect(card).toHaveAttribute('aria-expanded', 'true');
			await expect(card).toBeFocused();
			await expect(card).toBeInViewport();
			const navigation = width < 768 ? page.getByRole('banner') : main;
			await navigation.getByRole('link', { name: 'Klient:innen', exact: true }).click();
			await expect(query).toHaveValue('Dana');
			await query.fill('Luca');
			await expect(main).toContainText('Fehlende Versicherungsangaben · 1');
			await main.getByRole('link', { name: 'Versichertennummer bei Luca Berg öffnen' }).click();
			const insurance = main.locator('[data-section="client.insurance"]');
			const field = insurance.locator('[data-inline-field="insuranceNumber"]');
			await expect(insurance.locator('button[aria-expanded]').first()).toBeFocused();
			await field.locator('button[data-inline-start]').first().click();
			await field.getByRole('textbox').fill('TEST-6543');
			await field.getByRole('textbox').press('Tab');
			await expect(insurance.getByText('TEST-6543')).toBeVisible();
			await page.goBack();
			await expect(query).toHaveValue('Luca');
			await expect(main).toContainText('Fehlende Versicherungsangaben · 0');
			await main.getByRole('button', { name: 'Versicherungsfilter entfernen' }).click();
			await expect(query).toHaveValue('Luca');
			await expect(main.getByText('Luca Berg', { exact: true })).toBeVisible();
			await expect(main).not.toContainText('TEST-6543');
		},
	);
}
