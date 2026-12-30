import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function navigationTests() {
	test('signs in with a demo account and lands on the dashboard', { tag: ['@auth', '@shell'] }, async ({ page }) => {
		await signIn(page);
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Besi');
		await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
	});

	test('hides areas the role does not allow', { tag: ['@auth', '@shell'] }, async ({ page }) => {
		await signIn(page, 'jonas.keller@stille.ch');
		await expect(
			page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Aufgaben' }),
		).toHaveCount(0);
		await page.goto('/#/planner');
		await expect(page.getByText('Kein Zugriff')).toBeVisible();
	});

	test(
		'shows the offline banner when the connection is simulated away',
		{ tag: ['@sync', '@shell'] },
		async ({ page }) => {
			await signIn(page);
			await page.evaluate(() =>
				localStorage.setItem(
					'clinks.workspace.network',
					JSON.stringify({ minLatency: 0, maxLatency: 0, failureRate: 0, simulateOffline: true }),
				),
			);
			await page.reload();
			await expect(page.getByRole('alert').filter({ hasText: 'Keine Verbindung' })).toBeVisible();
		},
	);

	test(
		'switches the interface to English from a menu with flags, also in the app',
		{ tag: ['@shell', '@settings'] },
		async ({ page }) => {
			await page.goto('/#/login');
			await page.getByRole('button', { name: /^Sprachen/ }).click();
			// A menu, not a switch, so more languages fit; each with its flag and its own name.
			const english = page.getByRole('menuitemradio', { name: 'English' });
			await expect(page.getByRole('menuitemradio')).toHaveCount(2);
			await expect(english.locator('svg')).toHaveCount(1);
			await english.click();
			await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
			await expect(page.getByRole('menu')).toBeHidden();

			await page.goto('/#/login');
			await page.getByRole('button', { name: /^Languages/ }).click();
			await page.getByRole('menuitemradio', { name: 'Deutsch (Schweiz)' }).click();
			await signIn(page);
			await page.getByRole('complementary').getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
			await page.getByRole('menuitemradio', { name: 'English' }).click();
			await expect(page.getByRole('link', { name: 'Contacts' }).first()).toBeVisible();
		},
	);

	test(
		'shows only the current workspace’s booked modules and keeps subscription management accessible',
		{ tag: ['@auth', '@settings', '@shell'] },
		async ({ page }) => {
			await signIn(page);
			const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
			await expect(navigation.getByRole('link', { name: /^Physio\b/ })).toBeVisible();
			await expect(navigation.locator('a').filter({ hasText: /Spitex/ })).toHaveCount(0);

			// An owner following an old bookmark can still manage the subscription.
			await page.goto('/#/spitex');
			await expect(page.getByText('Spitex ist nicht gebucht', { exact: true })).toBeVisible();
			await page.getByRole('link', { name: 'Abo anpassen' }).click();
			await expect(page).toHaveURL(/#\/settings\/billing\?module=spitex/);

			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await expect(navigation.getByRole('link', { name: /^Spitex/ })).toBeVisible();
			await expect(navigation.getByRole('link', { name: 'Kalender' })).toBeVisible();
			await expect(navigation.locator('a').filter({ hasText: 'Physio' })).toHaveCount(0);
		},
	);

	test(
		'hides unavailable destinations from a care worker’s navigation, commands and shortcuts',
		{ tag: ['@auth', '@shell', '@spitex'] },
		async ({ page }) => {
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
			await expect(navigation.getByRole('link', { name: 'Kalender' })).toBeVisible();
			for (const name of ['Kontakte', 'Finanzen', 'Physio'])
				await expect(navigation.locator('a').filter({ hasText: name })).toHaveCount(0);

			await page.keyboard.press('ControlOrMeta+k');
			const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
			const search = palette.getByRole('combobox');
			const unavailable = ['Finanzen', 'Physio', 'Neue Rechnung', 'Neuer Kontakt'];
			await expect(palette.getByRole('option', { name: 'Kalender' })).toBeVisible();
			for (const name of unavailable) await expect(palette.getByRole('option', { name, exact: true })).toHaveCount(0);
			await search.fill('Kalender');
			await expect(palette.getByRole('option', { name: /Kalender/ }).first()).toBeVisible();
			for (const name of unavailable) {
				await search.fill(name);
				await expect(palette.getByRole('option').filter({ hasText: name })).toHaveCount(0);
			}
			await search.press('Escape');
			await expect(palette).toBeHidden();

			await navigation.getByRole('link', { name: 'Kalender' }).click();
			await expect(page).toHaveURL(/#\/calendar/);
			await page.keyboard.press('g');
			await page.keyboard.press('f');
			await page.keyboard.press('?');
			const shortcuts = page.getByRole('dialog', { name: 'Tastenkürzel' });
			await expect(shortcuts.getByText('Start', { exact: true })).toBeVisible();
			await expect(shortcuts.getByText('Finanzen', { exact: true })).toHaveCount(0);
			await expect(shortcuts.getByText('Physio', { exact: true })).toHaveCount(0);
			await expect(page).toHaveURL(/#\/calendar/);
			await page.keyboard.press('Escape');
			await expect(shortcuts).toBeHidden();
			await page.keyboard.press('g');
			await page.keyboard.press('d');
			await expect(page).toHaveURL(/#\/dashboard$/);
		},
	);

	test('keeps the shortcuts dialog reachable on a landscape phone', { tag: '@shell' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/mail');
		await page.getByRole('button', { name: 'Kontomenü' }).click();
		await page.getByRole('menuitem', { name: /Tastenkürzel/ }).click();
		const overview = page.getByRole('dialog', { name: 'Tastenkürzel' });
		await page.setViewportSize({ width: 844, height: 390 });
		await expect
			.poll(() =>
				overview.evaluate((dialog) => {
					const rect = dialog.getBoundingClientRect();
					return rect.top >= 0 && rect.bottom <= innerHeight && dialog.scrollHeight > dialog.clientHeight;
				}),
			)
			.toBe(true);
		await overview.locator('kbd').last().scrollIntoViewIfNeeded();
		await expect(overview.locator('kbd').last()).toBeInViewport();
		await page.screenshot({ path: test.info().outputPath('shortcuts-landscape.png') });
		await page.keyboard.press('Escape');
		await expect(overview).toHaveCount(0);
	});

	test(
		'bundles eight open visits into one dashboard line that leads to the plan',
		{ tag: ['@shell', '@spitex'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.evaluate(() => {
				const key = 'clinks.workspace.database.v2';
				const snapshot = JSON.parse(localStorage.getItem(key)!);
				const sample = snapshot.appointments.find((a: { kind: string }) => a.kind === 'spitex');
				const tomorrow = new Date();
				tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
				tomorrow.setUTCHours(10, 0, 0, 0);
				snapshot.invoices = [];
				snapshot.tasks = [];
				snapshot.appointments = Array.from({ length: 8 }, (_, index) => ({
					...sample,
					id: crypto.randomUUID(),
					title: 'Testbesuch ' + (index + 1),
					start: tomorrow.toISOString(),
					end: new Date(+tomorrow + 3600000).toISOString(),
					partyId: null,
					assigneeId: null,
					kind: 'spitex',
					status: 'planned',
				}));
				localStorage.setItem(key, JSON.stringify(snapshot));
			});
			await page.reload();
			// One line for all eight, naming the first ones, instead of a row per visit.
			const visits = page.getByRole('link', { name: /^Einsätze ohne Zuteilung: 8/ });
			await expect(visits).toHaveCount(1);
			await expect(visits).toContainText('Testbesuch 1');
			await visits.click();
			await expect(page).toHaveURL(/#\/calendar\?view=team/);
		},
	);

	test('keeps global search results and dismissal inside a short viewport', { tag: '@shell' }, async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 844, height: 390 });
		await expect(page.getByRole('main')).toHaveCount(1);
		await expect(page.getByRole('button', { name: /Suchen & Aktionen/ })).toHaveAttribute(
			'aria-keyshortcuts',
			/Control\+K/,
		);
		await page.keyboard.press('Control+k');
		const dialog = page.getByRole('dialog', { name: 'Befehle und Suche' });
		const last = dialog.getByRole('option').last();
		await expect(last).toBeAttached();
		await last.scrollIntoViewIfNeeded();
		const bounds = (await dialog.boundingBox())!;
		const result = (await last.boundingBox())!;
		expect(bounds.y).toBeGreaterThanOrEqual(0);
		expect(bounds.y + bounds.height).toBeLessThanOrEqual(390);
		expect(result.y + result.height).toBeLessThanOrEqual(bounds.y + bounds.height);
		await dialog.getByRole('button', { name: 'Schliessen' }).click();
		await expect(dialog).toBeHidden();
	});

	test('explains where to get help when a support mailbox is unconfigured', { tag: '@shell' }, async ({ page }) => {
		test.skip(!!process.env.VITE_SUPPORT_EMAIL, 'Exercises the default deployment without a public support mailbox');
		await signIn(page);
		await page.goto('/#/help');
		await expect(page.getByText('Bei Fragen wende dich an die Administration deines Arbeitsbereichs.')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Senden', exact: true })).toHaveCount(0);
	});

	test.describe('öffentlicher Einstieg', () => {
		test.use({ serviceWorkers: 'block' });

		test(
			'the workspace path opens sign-in and can be reloaded on www',
			{ tag: ['@auth', '@shell'] },
			async ({ page, baseURL }) => {
				// Exercise the hash router on the production hostname with the mock backend.
				await page.route('https://www.clinks.ch/**', async (route) => {
					const url = new URL(route.request().url());
					const path = url.pathname === '/workspace' ? '/' : url.pathname;
					await route.fulfill({ response: await route.fetch({ url: new URL(path + url.search, baseURL).href }) });
				});
				try {
					await page.goto('https://www.clinks.ch/workspace#/');
					await expect(page).toHaveURL('https://www.clinks.ch/workspace#/login');
					await page.reload();
					await expect(page.getByLabel('E-Mail-Adresse', { exact: true })).toBeVisible();
				} finally {
					// Finish in-flight asset requests before Playwright closes the page.
					await page.unrouteAll({ behavior: 'wait' });
				}
			},
		);
	});
}
