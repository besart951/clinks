import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Uses a synthetic set of orders on one isolated demo device.');

async function loadClients(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex/clients');
	await expect(page.getByRole('button', { name: /^Ohne nächsten Einsatz/ })).toBeVisible();
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const { id } = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!;
		const people = [
			'Zita Winter',
			'Berta Lenz',
			'Clara Suter',
			'Anna Berg',
			'David Maurer',
			'Eva Steiner',
			'Franz Herzog',
			'Gregor Schmid',
			'Hazel Berger',
		];
		const until = [
			'2026-11-23',
			'2026-11-24',
			'2026-12-23',
			'2026-12-24',
			'2026-11-22',
			'2026-11-22',
			'2026-11-23',
			'2026-11-23',
			'2026-11-21',
		];
		const orders = db.careOrders.filter((o) => o.tenantId === id).slice(0, people.length);
		const ids = orders.map((o) => o.partyId);
		db.careOrders = db.careOrders.filter((o) => o.tenantId !== id);
		for (const [i, o] of orders.entries()) {
			const party = db.parties.find((p) => p.id === o.partyId)!;
			party.displayName = people[i];
			const [firstName, lastName] = people[i].split(' ');
			Object.assign(
				db.partyPeople.find((p) => p.partyId === party.id)!,
				{ firstName, lastName },
			);
			if (i === 5) continue;
			o.validFrom = '2026-09-01';
			o.validUntil = until[i];
			if (i !== 7) db.careOrders.push(o);
			if ([0, 1, 7, 8].includes(i)) {
				const validFrom = i === 0 ? '2026-11-24' : i === 1 ? '2026-11-29' : '2026-12-01';
				db.careOrders.push({
					...o,
					id: ('00000000-0000-7000-8000-00000000000' + i) as typeof o.id,
					validFrom,
					validUntil: '2027-02-08',
				});
			}
		}
		for (const role of db.partyRoles.filter((r) => r.tenantId === id)) {
			if (role.role !== 'client') continue;
			const idx = ids.indexOf(role.partyId);
			role.status = idx === 6 ? 'paused' : idx < 0 ? 'ended' : 'active';
		}
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	await expect(page.getByRole('link', { name: 'Zita Winter', exact: true })).toBeVisible();
}
async function choose(page: Page, label: string) {
	await page
		.getByRole('button', { name: /^Filter(,|$)/ })
		.first()
		.click();
	await page.getByRole('combobox', { name: 'Verordnung (aktive Fälle)' }).click();
	await page.getByRole('option', { name: label, exact: true }).click();
	if (page.viewportSize()!.width < 640) await page.getByRole('button', { name: 'Fertig', exact: true }).click();
	else await page.keyboard.press('Escape');
}

for (const width of [1440, 390]) {
	test(
		'reviews one order per active client and returns from a corrected file at ' + width,
		{ tag: '@spitex' },
		async ({ page }) => {
			await loadClients(page);
			await page.setViewportSize({ width, height: 844 });
			await choose(page, 'Endet innert 30 Tagen');
			const main = page.getByRole('main');
			const rows = main.locator('a[href*="/spitex/clients/"]:visible');
			await expect(main.getByText('Endet innert 30 Tagen · 3 aktive Fälle')).toBeVisible();
			await expect(rows).toHaveText(['Zita Winter', 'Berta Lenz', 'Clara Suter']);
			if (width === 1440) {
				await expect(main.getByRole('columnheader', { name: 'Ärztliche Verordnung' })).toHaveAttribute(
					'aria-sort',
					'ascending',
				);
				await expect(main.getByRole('columnheader', { name: 'Status' })).toHaveCount(0);
				for (const viewport of [1440, 1024]) {
					await page.setViewportSize({ width: viewport, height: 844 });
					const edges = await main
						.locator('tbody tr td:first-of-type time')
						.evaluateAll((tags) => tags.map((el) => el.getBoundingClientRect().right));
					expect(edges).toHaveLength(3);
					expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
				}
				await page.setViewportSize({ width, height: 844 });
			}
			await expect(main.getByText('Nahtlos ab 24.11.2026')).toBeVisible();
			await expect(main.getByText('Lücke von 4 Tagen bis 29.11.2026')).toBeVisible();
			await expect(main.getByText('Noch 30 Tage')).toBeVisible();
			if (width < 640) await page.getByRole('button', { name: 'Karten', exact: true }).click();
			const search = main.getByRole('searchbox');
			await search.fill('Clara');
			await expect(rows).toHaveCount(1);
			await expect(main.getByText('Endet innert 30 Tagen · 1 aktiver Fall')).toBeVisible();
			expect(page.url()).not.toContain('Clara');
			await rows.first().press('Enter');
			await page.getByRole('button', { name: 'Verordnung bearbeiten' }).click();
			const form = page.getByRole('dialog');
			await form.getByLabel('Gültig bis').fill('2027-01-10');
			await form.getByRole('button', { name: 'Verordnung speichern' }).click();
			await expect(form).toBeHidden();
			await expect(page.locator('[data-section="client.order"]')).toContainText('10.01.2027');
			if (width === 1440) await main.getByRole('link', { name: 'Klient:innen', exact: true }).click();
			else await page.goBack();
			await expect(search).toHaveValue('Clara');
			await expect(
				main.getByText('Keine Treffer. Ändere die Suche oder entferne den Verordnungsfilter.'),
			).toBeVisible();
			await expect(main.getByText('Endet innert 30 Tagen · 0 aktive Fälle')).toBeVisible();
			if (width === 390)
				await expect(page.getByRole('button', { name: 'Karten', exact: true })).toHaveAttribute('aria-pressed', 'true');
			await search.clear();
			await expect(rows).toHaveCount(2);
			await choose(page, 'Abgelaufen');
			await expect(rows).toHaveCount(2);
			await expect(main.getByText('Lücke von 9 Tagen bis 01.12.2026')).toBeVisible();
			await choose(page, 'Ohne Verordnung');
			await expect(rows).toHaveCount(1);
			await expect(rows.first()).toContainText('Eva Steiner');
			await main.getByRole('button', { name: 'Verordnungsfilter entfernen' }).click();
			await expect(rows).toHaveCount(9);
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		},
	);
}
