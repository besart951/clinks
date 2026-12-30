import { expect, test } from '@playwright/test';
import { signIn } from '../helpers.ts';

export function navigationTests() {
	test('shows a skeleton only when loading takes long enough to notice', { tag: '@shell' }, async ({ page }) => {
		await signIn(page);
		const loading = page.locator('main [aria-busy="true"]');
		const opacity = () => loading.evaluate((element) => Number(getComputedStyle(element).opacity));

		// A quick answer: the list is there before the placeholder would have faded in.
		await page.goto('/#/contacts');
		await expect(page.getByRole('link', { name: 'Giuseppe Hofer' })).toBeVisible();
		await expect(loading).toHaveCount(0);

		// A slow answer: nothing at first, then the placeholder, then the list.
		await page.evaluate(() =>
			localStorage.setItem(
				'clinks.workspace.network',
				JSON.stringify({ minLatency: 2500, maxLatency: 2500, failureRate: 0, simulateOffline: false }),
			),
		);
		await page.reload();
		await page.goto('/#/finance/expenses');
		await expect(loading).toBeAttached();
		// It waits 300 ms and then fades in; by then a quick answer has replaced it.
		expect(
			await loading.evaluate((element) => {
				const style = getComputedStyle(element);
				return [style.animationName, style.animationDelay, style.animationFillMode];
			}),
		).toEqual(['loading-appear', '0.3s', 'both']);
		await expect.poll(opacity, { timeout: 2000 }).toBe(1);
		await expect(loading).toHaveCount(0, { timeout: 20_000 });
	});

	test(
		'keeps the platform name and account actions visible in the mobile admin header',
		{ tag: ['@shell', '@settings'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 800 });
			await page.goto('/#/login');
			await page.getByLabel('E-Mail-Adresse').fill('admin@clinks.ch');
			await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
			await page.getByRole('button', { name: 'Anmelden' }).click();
			const header = page.getByRole('banner');
			const title = header.getByText('CLinks Plattform', { exact: true });
			await expect(title).toBeVisible();
			expect(await title.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true);
			await header.getByRole('button', { name: /Sprachen/ }).click();
			await expect(page.getByRole('menu')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(header.getByRole('button', { name: 'Abmelden' })).toBeInViewport();
		},
	);

	test(
		'fits billing choices, storage providers and long team invitations on a narrow phone',
		{ tag: '@settings' },
		async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 800 });
			await signIn(page);
			const pageWidth = () => page.evaluate(() => document.documentElement.scrollWidth);

			await page.goto('/#/settings/billing');
			await page.getByRole('button', { name: 'Abo wechseln' }).first().click();
			const yearly = page.getByRole('tab', { name: /Jährlich/ });
			await yearly.click();
			await expect(yearly).toHaveAttribute('aria-selected', 'true');
			await expect.poll(pageWidth).toBe(320);

			await page.goto('/#/settings/storage');
			await page.locator('summary', { hasText: 'Eigenen Speicher verbinden' }).click();
			await page.getByRole('radio', { name: /Infomaniak/ }).check();
			await expect(page.getByRole('radio', { name: /Infomaniak/ })).toBeChecked();
			await expect.poll(pageWidth).toBe(320);

			await page.goto('/#/settings/team');
			await page.getByRole('button', { name: 'Benutzer einladen' }).click();
			const invite = page.getByRole('dialog', { name: 'Benutzer einladen' });
			const email = 'planung.therapiedokumentation.regionalkoordination@gesundheitsorganisation.example';
			await invite.getByRole('textbox', { name: 'E-Mail-Adresse' }).fill(email);
			await invite.getByRole('button', { name: 'Einladung senden' }).click();
			await expect(invite).toBeHidden();
			await expect(page.getByText(email, { exact: true })).toBeVisible();
			await expect.poll(pageWidth).toBe(320);
		},
	);

	test(
		'keeps keyboard focus inside the open phone navigation and restores the opener',
		{ tag: '@shell' },
		async ({ page }) => {
			await signIn(page);
			await page.setViewportSize({ width: 390, height: 844 });
			const header = page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' });
			const shortcuts = page.getByRole('navigation', { name: 'Schnellnavigation' });
			await expect(shortcuts.getByRole('link')).toHaveCount(5);
			await expect(shortcuts.getByRole('link', { name: 'Start' })).toHaveAttribute('aria-current', 'page');
			const drawer = page.getByRole('dialog', { name: 'Hauptnavigation' });
			const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
			await expect(navigation).toBeHidden();

			await header.press('Enter');
			await expect(drawer.getByRole('button', { name: 'Arbeitsbereich' })).toBeFocused();
			await page.keyboard.press('Shift+Tab');
			await expect(drawer.locator(':focus')).toHaveCount(1);
			await page.keyboard.press('Tab');
			await expect(drawer.getByRole('button', { name: 'Arbeitsbereich' })).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(drawer).toBeHidden();
			await expect(header).toBeFocused();
			await expect(header).toHaveAttribute('aria-expanded', 'false');
			await header.click();
			await drawer.getByRole('button', { name: /Suchen & Aktionen/ }).click();
			const palette = page.getByRole('dialog', { name: 'Befehle und Suche' });
			await expect(palette.getByRole('combobox')).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(drawer.getByRole('button', { name: /Suchen & Aktionen/ })).toBeFocused();
			await drawer.getByRole('button', { name: 'Kontomenü' }).click();
			await page.getByRole('menuitem', { name: 'Profil', exact: true }).click();
			await expect(page).toHaveURL(/#\/settings\/profile/);
			await expect(drawer).toBeHidden();

			await page.setViewportSize({ width: 1400, height: 900 });
			await expect(navigation).toBeVisible();
		},
	);

	test('fits every page into a phone screen, with touch-sized targets', { tag: '@shell' }, async ({ browser }) => {
		test.setTimeout(300_000);
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await context.newPage();
		const tooWide: string[] = [];
		const check = async (path: string) => {
			await page.goto(`/#${path}`);
			await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
			// Some pages settle with a redirect (e.g. to their first tab); measure once that is done.
			await page.waitForLoadState('networkidle');
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth).catch(() => -1)).not.toBe(-1);
			const width = await page.evaluate(() => document.documentElement.scrollWidth);
			if (width > 390) tooWide.push(`${path}: ${width}px`);
		};
		/** The first link on a page that leads to a record, e.g. a contact. */
		const firstRecord = async (path: string, pattern: RegExp) => {
			await page.goto(`/#${path}`);
			await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
			let link: string | undefined;
			await expect
				.poll(async () => {
					link = await page
						.evaluate(
							(source) =>
								[...document.querySelectorAll('a[href]')]
									.map((a) => a.getAttribute('href')!)
									.find((value) => new RegExp(source).test(value)),
							pattern.source,
						)
						.catch(() => undefined);
					return link;
				})
				.toBeTruthy();
			return link ? link.slice(link.indexOf('#') + 1).split('?')[0] : null;
		};

		await page.goto('/');
		await page.evaluate(() => localStorage.clear());
		for (const path of ['/login', '/signup', '/forgot-password']) await check(path);

		await signIn(page);
		const details = [
			await firstRecord('/contacts', /\/contacts\/[0-9a-f-]{36}/),
			await firstRecord('/physio', /\/physio\/[0-9a-f-]{36}/),
			await firstRecord('/dashboard', /\/planner\/[0-9a-f-]{36}/),
			await firstRecord('/mail/campaigns', /\/campaigns\/[0-9a-f-]{36}/),
			await firstRecord('/finance', /\/finance\/invoices\/[0-9a-f-]{36}/),
			await firstRecord('/calendar?view=resources', /\/team\/[0-9a-f-]{36}/),
		];
		for (const path of [
			'/dashboard',
			'/contacts',
			'/calendar',
			'/calendar?view=week',
			'/calendar?view=month',
			'/calendar?view=board&types=tasks',
			'/calendar?view=list&unit=month',
			'/mail',
			'/mail/campaigns',
			'/mail/templates',
			'/documents',
			'/physio',
			'/finance',
			'/finance/payments',
			'/finance/expenses',
			'/finance/reports',
			'/finance/invoices/new',
			'/activity',
			'/notifications',
			'/help',
			'/settings',
			'/settings/profile',
			'/settings/team',
			'/settings/roles',
			'/settings/billing',
			'/settings/privacy',
			'/settings/storage',
			'/settings/mail',
			'/onboarding',
			...(details as string[]),
		])
			await check(path);

		await page.goto('/#/dashboard');
		await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		const client = await firstRecord('/spitex/clients', /\/spitex\/clients\/[0-9a-f-]{36}/);
		for (const path of [
			'/spitex',
			'/spitex/clients',
			'/spitex/clients?view=cards',
			'/spitex/time',
			'/calendar?view=list&mine=1',
			client!,
		])
			await check(path);
		expect(tooWide).toEqual([]);
		await context.close();
	});

	test('gives fingers big enough targets on a touch screen', { tag: '@shell' }, async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await context.newPage();
		await signIn(page);
		await page.goto('/#/finance/expenses');
		await page.getByRole('button', { name: 'Neue Ausgabe' }).click();
		const sheet = page.getByRole('dialog', { name: 'Neue Ausgabe' });
		for (const target of [sheet.getByLabel('Beschreibung'), sheet.getByRole('button', { name: 'Speichern' })])
			expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(40);
		// The receipt is picked with our own button, not the browser's «Choose File» field.
		await expect(sheet.getByRole('button', { name: 'Beleg wählen' })).toBeVisible();
		// Bigger buttons must still fit: the mail footer with three of them stays inside the screen.
		await page.goto('/#/mail');
		await page.getByRole('button', { name: 'Neue Mail' }).click();
		// Exact: a mail in the list may contain the word «senden».
		const send = page.getByRole('button', { name: 'Senden', exact: true });
		await expect(send).toBeInViewport({ ratio: 1 });
		await context.close();
	});

	test(
		'leads every role out of «Kein Zugriff» and into the settings it may open',
		{ tag: ['@settings', '@shell'] },
		async ({ page }) => {
			await signIn(page, 'sandra.roth@stille.ch');
			await page.goto('/#/settings');
			await expect(page).toHaveURL(/#\/settings\/profile$/);
			await page.goto('/#/settings/team');
			await expect(page.getByText('Kein Zugriff', { exact: false }).first()).toBeVisible();
			await page.getByRole('link', { name: 'Zur Startseite' }).click();
			await expect(page).toHaveURL(/#\/dashboard$/);
		},
	);

	test('shows notifications with their count in the phone tab bar', { tag: '@shell' }, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signIn(page);
		const tabs = page.getByRole('navigation', { name: 'Schnellnavigation' });
		const alerts = tabs.getByRole('link', { name: /Benachrichtigungen, \d+ ungelesen/ });
		await expect(alerts).toBeVisible();
		await alerts.click();
		await expect(page).toHaveURL(/#\/notifications$/);
	});
}
