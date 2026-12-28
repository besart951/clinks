import { expect, test } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database.ts';
import { signIn } from './helpers';
import { layoutProblems } from './layout-probe';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated demo workspace.');
test.use({ hasTouch: true });

for (const width of [320, 390]) {
	test(
		'keeps record actions, navigation and editable rows together at ' + width,
		{ tag: ['@shell', '@contacts', '@layout'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
			const close = form.getByRole('button', { name: 'Schliessen', exact: true });
			await expect(close).toBeVisible();
			const target = (await close.boundingBox())!;
			expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
			await form.getByLabel('Vorname').fill('Mia');
			await form.getByLabel('Nachname').fill('Versionsprobe');
			await form.getByRole('button', { name: 'Speichern' }).tap();
			const name = page.getByRole('heading', { name: 'Mia Versionsprobe', exact: true });
			await expect(name).toBeVisible();
			const toolbar = page.locator('.workspace-header');
			const back = toolbar.getByRole('link', { name: 'Kontakte' });
			const menu = toolbar.getByRole('button', { name: 'Weitere Aktionen' });
			await expect(back).toBeVisible();
			const nav = page.getByRole('navigation', { name: 'Schnellnavigation' });
			await expect(nav.getByRole('link', { name: 'Kontakte' })).toHaveAttribute('aria-current', 'page');
			const next = page.locator('[data-record-heading]').getByRole('button', { name: 'Neuer Termin' });
			await expect(next).toBeInViewport();
			await expect.poll(async () => (await next.boundingBox())!.width).toBeGreaterThan(width * 0.72);

			const card = page.getByRole('region', { name: 'Stammdaten', exact: true });
			const first = card.getByRole('button', { name: 'Mia', exact: true });
			const last = card.getByRole('button', { name: 'Versionsprobe', exact: true });
			await expect(last).toBeVisible();
			const box = (await first.boundingBox())!;
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect((await last.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height);
			await first.tap();
			await expect(card.getByLabel('Vorname')).toBeFocused();
			await page.keyboard.press('Escape');
			await expect.poll(() => layoutProblems(page)).toEqual([]);

			await menu.tap();
			await page.getByRole('menuitem', { name: 'Hauptnavigation' }).tap();
			const drawer = page.getByRole('dialog', { name: 'Hauptnavigation' });
			await expect(drawer.getByRole('button', { name: 'Arbeitsbereich' })).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(menu).toBeFocused();
			await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
			const lines = await name.evaluate((el) =>
				Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
			);
			expect(lines).toBeLessThanOrEqual(2);
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await page.locator('html').evaluate((root) => root.style.removeProperty('font-size'));
			await page.setViewportSize({ width: 1440, height: 900 });
			await expect(toolbar).toBeHidden();
			await expect(page.getByRole('main').getByRole('link', { name: 'Kontakte', exact: true })).toBeVisible();
			await page.setViewportSize({ width, height: 844 });
			await back.tap();
			await expect(page).toHaveURL(/#\/contacts$/);
			await expect(toolbar.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' })).toBeVisible();
			await expect(menu).toHaveCount(0);
		},
	);
}

test(
	'a contact reader can navigate without being offered write actions',
	{ tag: ['@shell', '@contacts', '@auth'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 740 });
		await signIn(page);
		await page.goto('/#/contacts');
		await page.getByRole('link', { name: 'Luca Baumann', exact: true }).first().click();
		await expect(page.getByRole('heading', { name: 'Luca Baumann', level: 1 })).toBeVisible();
		await page.evaluate(() => {
			const key = 'clinks.workspace.database.v2';
			const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
			const { tenantId } = JSON.parse(localStorage.getItem('clinks.workspace.session')!);
			const userId = db.users.find((u) => u.email === 'besi@stille.ch')!.id;
			const member = db.memberships.find((m) => m.userId === userId && m.tenantId === tenantId)!;
			const reader = db.roles.find((role) => role.tenantId === tenantId && role.id !== member.roleId)!;
			Object.assign(reader, { kind: 'custom', permissions: ['contacts.read'] });
			member.roleId = reader.id;
			localStorage.setItem(key, JSON.stringify(db));
		});
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Luca Baumann', level: 1 })).toBeVisible();
		const header = page.locator('[data-record-heading]');
		await expect(header.getByRole('button', { name: 'Neuer Termin' })).toHaveCount(0);
		await expect(
			page.getByRole('region', { name: 'Stammdaten', exact: true }).locator('[data-inline-start]'),
		).toHaveCount(0);
		await expect(
			page.getByRole('navigation', { name: 'Schnellnavigation' }).getByRole('link', { name: 'Kalender' }),
		).toHaveCount(0);
		await page.locator('.workspace-header').getByRole('button', { name: 'Weitere Aktionen' }).tap();
		await expect(page.getByRole('menuitem', { name: 'Hauptnavigation' })).toBeVisible();
		await expect(page.getByRole('menuitem')).toHaveCount(1);
		await page.keyboard.press('Escape');
		await page.setViewportSize({ width: 1440, height: 900 });
		await expect(page.locator('.workspace-header')).toBeHidden();
		await expect(header.getByRole('button', { name: 'Weitere Aktionen' })).toHaveCount(0);
	},
);

for (const role of ['patient', 'client'] as const) {
	test(
		'keeps the insurance title and toggle readable with a long insurer name in a ' + role + ' record',
		{ tag: ['@layout', role === 'patient' ? '@physio' : '@spitex'] },
		async ({ page }) => {
			await signIn(page);
			if (role === 'client') {
				await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
				await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
				await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
			}
			const name = 'Krankenkassenversicherungsgesellschaft für die ganze Familie';
			const id = await page.evaluate(
				({ role, name }) => {
					const key = 'clinks.workspace.database.v2';
					const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
					const { tenantId } = JSON.parse(localStorage.getItem('clinks.workspace.session')!);
					const link = db.partyLinks.find((l) => l.tenantId === tenantId && l.kind === 'insurer' && l.role === role)!;
					db.parties.find((p) => p.id === link.linkedPartyId)!.displayName = name;
					db.partyOrganizations.find((p) => p.partyId === link.linkedPartyId)!.name = name;
					localStorage.setItem(key, JSON.stringify(db));
					return link.partyId;
				},
				{ role, name },
			);
			await page.goto('about:blank');
			await page.setViewportSize({ width: 320, height: 844 });
			await page.goto('/#/' + (role === 'patient' ? 'physio' : 'spitex/clients') + '/' + id);
			await page.addStyleTag({ content: ':root {font-size: 125%}' });
			const button = page.getByRole('button', { name: 'Versicherung ' + name, exact: true });
			await expect(button).toBeVisible();
			await button.scrollIntoViewIfNeeded();
			await page.evaluate(async () => {
				await document.fonts.ready;
			});
			expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
			const title = button.getByText('Versicherung', { exact: true });
			expect(
				await title.evaluate((el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
			).toBeLessThan(1.5);
			expect(await layoutProblems(page)).toEqual([]);
			const wasOpen = await button.getAttribute('aria-expanded');
			await button.tap();
			await expect(button).toHaveAttribute('aria-expanded', wasOpen === 'true' ? 'false' : 'true');
		},
	);
}
