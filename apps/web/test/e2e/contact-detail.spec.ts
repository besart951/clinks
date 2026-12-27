import { expect, test } from '@playwright/test';
import { addContactField, addContactSection, signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses demo roles and isolated clipboard data.');

for (const width of [1440, 390, 320]) {
	test(
		'edits compact contact values and copies only selected fields at ' + width + 'px',
		{ tag: '@contacts' },
		async ({ page }, info) => {
			await page.setViewportSize({ width, height: 900 });
			await page.addInitScript(() =>
				Object.defineProperty(navigator, 'clipboard', {
					value: {
						writeText: async (value: string) => {
							document.documentElement.dataset.copied = value;
						},
					},
				}),
			);
			await signIn(page);
			await page.goto('/#/contacts?new=1');
			const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
			await form.getByLabel('Vorname').fill('Lina');
			await form.getByLabel('Nachname').fill('Feldtest');
			await addContactField(page, 'E-Mail');
			await form.getByRole('textbox', { name: 'E-Mail' }).fill('lina@example.ch');
			await addContactField(page, 'Rollen');
			await form.getByRole('switch', { name: 'Patient:in' }).click();
			await form.getByRole('button', { name: 'Speichern' }).click();
			const master = page.getByRole('region', { name: 'Stammdaten', exact: true });
			await master.getByRole('button', { name: 'Lina', exact: true }).click();
			await master.getByLabel('Vorname').fill('Lena');
			await page.keyboard.press('Tab');
			await expect(master.getByLabel('Nachname')).toBeFocused();
			await master.getByLabel('Nachname').fill('Verwerfen');
			await page.keyboard.press('Escape');
			await expect(page.getByRole('heading', { name: 'Lena Feldtest' })).toBeVisible();
			await expect(master.getByRole('button', { name: /kopieren/ })).toHaveCount(0);
			const points = page.getByRole('region', { name: 'Kontaktpunkte' });
			await points.getByRole('button', { name: 'lina@example.ch', exact: true }).click();
			const input = points.getByRole('textbox', { name: /E-Mail/ });
			await input.fill('ungültig');
			await page.getByRole('heading', { level: 1 }).click();
			await expect(points.getByRole('alert')).toBeVisible();
			const email = 'lena.feldtest.mit.langem.namen@example.ch';
			await input.fill(email);
			await master.getByRole('button', { name: 'Feldtest', exact: true }).click();
			await expect(master.getByLabel('Nachname')).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(points.getByText(email, { exact: true })).toBeVisible();
			// A wrap opportunity after @ must keep the domain, accessible name and copied address intact.
			const address = points.getByRole('button', { name: email, exact: true });
			await expect(address).toBeVisible();
			expect(await address.evaluate((button) => button.querySelector('wbr')?.nextSibling?.textContent)).toBe(
				'example.ch',
			);
			await points.getByRole('button', { name: /kopieren/ }).click();
			await expect(page.locator('html')).toHaveAttribute('data-copied', email);
			const care = page.getByRole('region', { name: 'Versicherung & Abrechnung' });
			await expect(care.getByRole('button', { name: 'Physio', exact: true })).toHaveCount(0);
			await care.getByRole('button', { name: 'Feld hinzufügen' }).click();
			await page.getByRole('menuitem', { name: 'AHV-Nr.' }).click();
			const ahv = care.getByRole('textbox', { name: 'AHV-Nr.' });
			await ahv.pressSequentially('7561234567897');
			await ahv.press('Enter');
			await expect(ahv).toHaveCount(0);
			const copyAhv = care.getByRole('button', { name: /AHV.*kopieren/ });
			await expect(copyAhv).toHaveCount(0);
			await care.getByRole('button', { name: 'Anzeigen' }).click();
			await copyAhv.click();
			await expect
				.poll(async () => (await page.locator('html').getAttribute('data-copied'))?.replaceAll('.', ''))
				.toBe('7561234567897');
			await care.getByRole('button', { name: 'Verbergen' }).click();
			await expect(copyAhv).toHaveCount(0);
			await expect(care).not.toContainText('756.1234.5678.97');
			await expect(care.getByRole('button', { name: 'Anzeigen' })).toBeVisible();
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			await page.screenshot({ path: info.outputPath('contact-' + width + '.png') });
		},
	);
}

test(
	'keeps the main address in master data and collapses the remaining addresses',
	{ tag: '@contacts' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts?new=1');
		const form = page.getByRole('dialog', { name: 'Neuer Kontakt' });
		await form.getByLabel('Nachname').fill('Adresswechsel');
		await form.getByRole('button', { name: 'Speichern' }).click();
		const master = page.getByRole('region', { name: 'Stammdaten', exact: true });
		await addContactSection(page, 'Adresse');
		const address = master.getByRole('form', { name: 'Adresse hinzufügen' });
		async function add(street: string) {
			await address.getByLabel('Strasse', { exact: true }).fill(street);
			await address.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
			await expect(address).toBeHidden();
		}
		await add('Rainweg 1');
		const other = master.getByText('Weitere Adressen (1)', { exact: true });
		await expect(other).toHaveCount(0);
		await master.getByRole('button', { name: 'Adresse hinzufügen' }).click();
		await add('Seeweg 2');
		await expect(master.getByText('Seeweg 2', { exact: true })).toBeHidden();
		await other.click();
		await master.getByRole('button', { name: 'Aktionen für Seeweg 2' }).click();
		await page.getByRole('menuitem', { name: 'Als Haupteintrag festlegen' }).click();
		await expect(master.locator('details').getByText('Rainweg 1', { exact: true })).toBeVisible();
		await other.click();
		await expect(master.getByText('Seeweg 2', { exact: true })).toBeVisible();
		await expect(master.getByText('Rainweg 1', { exact: true })).toBeHidden();
	},
);

test('restores the compact card and its accessible heading after reload', { tag: '@contacts' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/contacts');
	await page.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Nicole Weber');
	await page.getByRole('link', { name: 'Nicole Weber', exact: true }).click();
	const card = page.getByRole('region', { name: 'Stammdaten', exact: true });
	const toggle = card.getByRole('heading', { level: 2 }).getByRole('button');
	await expect(card).toHaveAttribute('data-detail-card', '');
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await page.reload();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(card.locator('[inert]')).toHaveCount(1);
	await toggle.click();
	await expect(card.getByRole('button', { name: 'Nicole', exact: true })).toBeVisible();
});

test(
	'keeps contact values readable and aligns actions across breakpoints',
	{ tag: ['@contacts', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts');
		await page.getByLabel('Name, E-Mail, Telefon, Ort …').fill('Nicole Weber');
		await page.getByRole('link', { name: 'Nicole Weber', exact: true }).click();
		const rows = page
			.getByRole('region', { name: 'Kontaktpunkte' })
			.locator('li')
			.filter({ has: page.locator('[data-inline-field]') });
		await expect(rows).toHaveCount(2);
		const master = page.getByRole('region', { name: 'Stammdaten', exact: true });
		const values = master.getByText(/^(Nicole|Weber|10\.04\.1972|Deutsch)$/);
		await expect(values).toHaveCount(4);
		for (const width of [390, 320, 768, 900, 1024, 1152, 1280, 1440]) {
			await page.setViewportSize({ width, height: 900 });
			await expect
				.poll(() =>
					values.evaluateAll((elements) =>
						elements
							.filter((element) => {
								const range = document.createRange();
								range.selectNodeContents(element);
								return range.getClientRects().length !== 1 || element.scrollWidth > element.clientWidth + 1;
							})
							.map((element) => element.textContent),
					),
				)
				.toEqual([]);
			if (width < 768) {
				await expect
					.poll(() =>
						rows.evaluateAll((items) =>
							items.every((item) => {
								const caption = item.querySelector('[data-inline-field] > :first-child')!.getBoundingClientRect();
								const value = item.querySelector('[data-inline-start]')!.getBoundingClientRect();
								const controls = [...item.querySelectorAll('button, a')].map((node) => node.getBoundingClientRect());
								return (
									caption.bottom <= value.top &&
									controls.every(
										(control) =>
											control.width >= 44 &&
											control.height >= 44 &&
											(control.top >= caption.bottom || control.left >= caption.right),
									)
								);
							}),
						),
					)
					.toBe(true);
			}
			await expect
				.poll(() =>
					rows.evaluateAll((items) => {
						const center = (element: Element) => {
							const rect = element.getBoundingClientRect();
							return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
						};
						const icons = items.map((item) => {
							const field = item.querySelector('[data-inline-field]')!;
							return {
								channel: center(field.querySelector(':scope > :last-child > svg')!),
								menu: center(item.querySelector('[aria-haspopup="menu"]')!),
								value: center(field.querySelector('[data-inline-start]')!),
							};
						});
						return Math.max(
							...icons.flatMap(({ channel, menu, value }) => [
								Math.abs(channel.x - icons[0]!.channel.x),
								Math.abs(menu.x - icons[0]!.menu.x),
								Math.abs(channel.y - value.y),
								Math.abs(menu.y - value.y),
							]),
						);
					}),
				)
				.toBeLessThanOrEqual(1);
		}
	},
);
