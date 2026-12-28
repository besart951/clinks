import { expect, test, type Page } from '@playwright/test';
import { copyRecord } from './copy-contact-fixture.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses synthetic demo records and an isolated clipboard.');

async function clipboard(page: Page, denied = false) {
	const writes: string[] = [];
	await page.exposeFunction('acceptCopy', (text: string) => {
		writes.push(text);
	});
	await page.addInitScript((denied) => {
		Object.defineProperty(navigator, 'clipboard', {
			value: {
				writeText: async (text: string) => {
					if (denied) throw new DOMException('Denied', 'NotAllowedError');
					await (window as typeof window & { acceptCopy: (text: string) => Promise<void> }).acceptCopy(text);
				},
			},
		});
	}, denied);
	return writes;
}

for (const area of ['physio', 'spitex'] as const) {
	test(
		'copies only the selected value from the ' + area + ' record and contact',
		{ tag: ['@contacts', area === 'physio' ? '@physio' : '@spitex'] },
		async ({ page }) => {
			const writes = await clipboard(page);
			const id = await copyRecord(page, area);
			const fields = [
				['Telefon', '+41325550101'],
				['Mobile', '+41795550202'],
				['E-Mail-Adresse', 'test@example.ch'],
				['Versichertennummer', 'TEST-1234'],
			];
			const expected: string[] = [];
			for (const width of [1440, 390, 320]) {
				await page.setViewportSize({ width, height: 844 });
				if (width === 320) {
					await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
					const email = page.getByRole('button', { name: /test@\s*example\.ch/i }).first();
					await expect(email).toBeVisible();
					const lines = await email.evaluate((button) => {
						const range = document.createRange();
						range.selectNodeContents(button);
						return new Set(
							[...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.y)),
						).size;
					});
					expect(lines).toBeLessThanOrEqual(2);
				}
				for (const [label, value] of fields) {
					const copy = page.getByRole('button', { name: '«' + label + '» kopieren', exact: true });
					const url = page.url();
					await expect(copy).toBeVisible();
					expect(writes).toEqual(expected);
					if (width === 1440) await copy.press('Enter');
					else await copy.click();
					expected.push(value);
					await expect.poll(() => writes).toEqual(expected);
					await expect(page.getByText('Kopiert', { exact: true }).first()).toBeVisible();
					await expect(page).toHaveURL(url);
					await expect(page.locator('[data-inline-field][data-editing]')).toHaveCount(0);
				}
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			}
			await page.goto('/#/contacts/' + id);
			const insurance = page.getByRole('region', { name: 'Versicherung & Abrechnung' });
			await insurance.getByRole('button', { name: /Versichertennummer.*kopieren/ }).press('Space');
			expected.push('TEST-1234');
			await expect.poll(() => writes).toEqual(expected);
			const points = page.getByRole('region', { name: 'Kontaktpunkte' });
			for (const [, value] of fields.slice(0, 2)) {
				const row = points.getByRole('listitem').filter({ hasText: value });
				await row.getByRole('button', { name: /kopieren/ }).click();
				expected.push(value);
				await expect.poll(() => writes).toEqual(expected);
			}
		},
	);
}

test(
	'reports denied clipboard access without a success message',
	{ tag: ['@contacts', '@physio'] },
	async ({ page }) => {
		const writes = await clipboard(page, true);
		await copyRecord(page, 'physio');
		await page.getByRole('button', { name: /Versichertennummer.*kopieren/ }).click();
		await expect(page.getByText('Kopieren fehlgeschlagen', { exact: true })).toBeVisible();
		await expect(page.getByText('Kopiert', { exact: true })).toHaveCount(0);
		expect(writes).toEqual([]);
	},
);

test(
	'withholds copy actions for blank fields and contacts without the care role',
	{ tag: ['@contacts', '@physio'] },
	async ({ page }) => {
		const writes = await clipboard(page);
		const id = await copyRecord(page, 'physio');
		await page.evaluate((id) => {
			const key = 'clinks.workspace.database.v2';
			const db = JSON.parse(localStorage.getItem(key)!);
			db.patientFacets.find((facet: { partyId: string }) => facet.partyId === id).insuranceNumber = '  ';
			localStorage.setItem(key, JSON.stringify(db));
		}, id);
		await page.reload();
		const field = page.locator('[data-inline-field="insuranceNumber"]');
		await expect(field).toBeVisible();
		await expect(field.getByRole('button', { name: /kopieren/ })).toHaveCount(0);
		await page.evaluate((id) => {
			const key = 'clinks.workspace.database.v2';
			const db = JSON.parse(localStorage.getItem(key)!);
			db.patientFacets.find((facet: { partyId: string }) => facet.partyId === id).insuranceNumber = 'TEST-1234';
			db.partyRoles = db.partyRoles.filter(
				(r: { partyId: string; role: string }) => r.partyId !== id || r.role !== 'patient',
			);
			localStorage.setItem(key, JSON.stringify(db));
		}, id);
		await page.goto('about:blank');
		await page.goto('/#/contacts/' + id);
		await expect(page.getByRole('region', { name: 'Kontaktpunkte' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Versicherung & Abrechnung' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /Versichertennummer.*kopieren/ })).toHaveCount(0);
		await expect(page.getByText('TEST-1234')).toHaveCount(0);
		expect(writes).toEqual([]);
	},
);

for (const width of [390, 1440]) {
	test(
		'keeps the result of the most recent copy across fields at ' + width,
		{ tag: ['@contacts', '@spitex'] },
		async ({ page }) => {
			// Isolate the clipboard. Let a second request resolve after a later one has failed.
			await page.addInitScript(() => {
				let attempt = 0;
				Object.defineProperty(navigator, 'clipboard', {
					value: {
						writeText: async () => {
							const current = ++attempt;
							if (current === 2)
								await new Promise<void>((resolve) =>
									window.addEventListener('finish-copy', () => resolve(), { once: true }),
								);
							if (current === 3) throw new DOMException('Denied', 'NotAllowedError');
						},
					},
				});
			});
			await copyRecord(page, 'spitex');
			await page.setViewportSize({ width, height: 844 });
			const url = page.url();
			const copy = async (label: string) => {
				const button = page.getByRole('button', { name: '«' + label + '» kopieren', exact: true });
				if (width === 1440) await button.press('Enter');
				else await button.click();
				await expect(button).toBeFocused();
			};
			const ok = page.getByText('Kopiert', { exact: true });
			const denied = page.getByText('Kopieren fehlgeschlagen', { exact: true });
			await copy('Telefon');
			await expect(ok).toBeVisible();
			await copy('Mobile');
			await copy('Versichertennummer');
			await expect(denied).toBeVisible();
			await expect(ok).toHaveCount(0);
			await page.evaluate(async () => {
				window.dispatchEvent(new Event('finish-copy'));
				await new Promise(requestAnimationFrame);
			});
			await expect(denied).toBeVisible();
			await expect(ok).toHaveCount(0);
			await copy('E-Mail-Adresse');
			await expect(ok).toHaveCount(1);
			await expect(denied).toHaveCount(0);
			await expect(page).toHaveURL(url);
			await expect(page.locator('[data-inline-field][data-editing]')).toHaveCount(0);
		},
	);
}
