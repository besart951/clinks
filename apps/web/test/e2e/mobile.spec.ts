import { employmentEntryFlow } from './employment-entries.ts';
import { expect, test, type Locator } from '@playwright/test';
import { failOnCspViolations } from './csp-guard.ts';
import { addContactField, addContactSection, signIn } from './helpers.ts';

// Phones and touch screens: layout, navigation and target sizes.
failOnCspViolations();

for (const width of [390, 1024, 1440]) {
	test(`fits the file list to its own width at ${width} px`, { tag: '@documents' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await signIn(page);
		await page.goto('/#/documents');
		const name = page.getByText('Kostengutsprache.txt', { exact: true });
		await expect(name).toBeVisible();
		// The whole name shows: the list takes the width a closed preview would otherwise reserve.
		expect(await name.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true);
		const tops = await page
			.getByRole('group', { name: 'Sortierung' })
			.getByRole('button')
			.evaluateAll((sorters) =>
				sorters
					.filter((sorter) => sorter.getClientRects().length > 0)
					.map((sorter) => sorter.getBoundingClientRect().top),
			);
		expect(tops).toHaveLength(3);
		expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
		const folder = page.getByRole('button', { name: /^Formulare/ }).last();
		expect(
			await folder
				.locator('span')
				.first()
				.evaluate((el) => el.clientWidth >= el.scrollWidth),
		).toBe(true);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	});
}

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

test(
	'shows a care worker’s booked visits on the phone without links to hidden modules',
	{ tag: ['@spitex', '@auth'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		const shortcuts = page.getByRole('navigation', { name: 'Schnellnavigation' });
		await expect(shortcuts.getByRole('link', { name: 'Kalender' })).toBeVisible();
		await expect(shortcuts.locator('a').filter({ hasText: /Finanzen|Physio|Kontakte/ })).toHaveCount(0);
		await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
		const menu = page.getByRole('navigation', { name: 'Hauptnavigation' });
		await expect(menu.getByRole('link', { name: 'Kalender' })).toBeVisible();
		await expect(menu.locator('a').filter({ hasText: /Finanzen|Physio|Kontakte/ })).toHaveCount(0);
	},
);

test('finds the way around the calendar on a phone', { tag: '@calendar' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/#/calendar');
	// The calendar view, a day by default, the date in the middle, the week to pick a day from.
	await expect(page.getByRole('tablist', { name: 'Ansicht' }).getByRole('tab', { name: 'Kalender' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
	const units = page.getByRole('group', { name: 'Zeitraum' }).filter({ visible: true });
	await expect(units.getByRole('button', { name: 'Tag' })).toHaveAttribute('aria-pressed', 'true');
	const week = page.getByRole('group', { name: 'Woche' });
	await expect(week.getByRole('button')).toHaveCount(7);
	const tomorrow = week.locator('[aria-pressed="true"] + button');
	const name = await tomorrow.getAttribute('aria-label');
	await tomorrow.click();
	await expect(week.getByRole('button', { name: name! })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'Heute', exact: true })).toBeVisible();
	await expect(page.getByRole('term').filter({ hasText: 'Geplante Zeit' })).toBeVisible();
	// Nothing scrolls sideways, and a new appointment is a thumb away.
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await page.getByRole('button', { name: 'Neuer Termin' }).click();
	await expect(page.getByRole('dialog', { name: 'Neuer Termin' })).toBeVisible();
	await page.keyboard.press('Escape');
	await units.getByRole('button', { name: 'Woche' }).click();
	await expect(page).toHaveURL(/unit=week/);
	await expect(week).toHaveCount(0);
	const days = page.getByRole('region', { name: 'Termine der Woche' });
	const back = page.getByRole('button', { name: 'Vorherige Tage anzeigen' });
	const next = page.getByRole('button', { name: 'Weitere Tage anzeigen' });
	await expect(days).toBeVisible();
	await expect(back).toBeDisabled();
	await expect(page.getByText('Tage 1–2 von 7')).toBeVisible();
	const time = days.getByText('08:00', { exact: true }).first();
	const before = await time.boundingBox();
	const headers = days.locator('[data-grid-head]');
	const firstDay = await headers.first().boundingBox();
	await next.click();
	await expect(page.getByText('Tage 3–4 von 7')).toBeVisible();
	// Native scrolling must settle on a full day, including when using the keyboard.
	await days.press('ArrowRight');
	await expect(page.getByText('Tage 4–5 von 7')).toBeVisible();
	await expect.poll(async () => (await headers.nth(3).boundingBox())?.x).toBeCloseTo(firstDay!.x, 0);
	await days.press('ArrowLeft');
	await expect.poll(async () => (await headers.nth(2).boundingBox())?.x).toBeCloseTo(firstDay!.x, 0);
	await next.click();
	await next.click();
	await expect(next).toBeDisabled();
	await expect(page.getByText('Tage 6–7 von 7')).toBeVisible();
	expect((await time.boundingBox())!.x).toBe(before!.x);
	await back.click();
	await expect(next).toBeEnabled();
});

test(
	'reaches every finance page and clears the named invoice filter on a narrow phone',
	{ tag: '@finance' },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 740 });
		await signIn(page);
		await page.goto('/#/finance');
		const nav = page.getByRole('navigation', { name: 'Finanzen' });
		await expect(nav.getByRole('link')).toHaveCount(4);
		for (const link of await nav.getByRole('link').all()) await expect(link).toBeInViewport({ ratio: 1 });
		await page.getByRole('button', { name: 'Anzeigen', exact: true }).click();
		const clear = page.getByRole('button', { name: 'Filter «Zur Mahnung fällig» entfernen' });
		await expect(clear).toContainText('Zur Mahnung fällig');
		await clear.click();
		await expect(clear).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Anzeigen', exact: true })).toBeVisible();
		for (const name of ['Zahlungseingang', 'Ausgaben', 'Buchhaltung', 'Rechnungen']) {
			const link = nav.getByRole('link', { name, exact: true });
			await link.click();
			await expect(link).toHaveAttribute('aria-current', 'page');
		}
	},
);

test(
	'keeps the appointment dialog and side sheets inside a phone screen without sideways scrolling',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 800 });
		/** Elements of the open sheet or dialog that scroll sideways. */
		const sideways = () =>
			page.evaluate(() =>
				[...document.querySelectorAll('[data-slot="sheet-content"], [data-slot="dialog-content"]')].flatMap((sheet) =>
					[sheet, ...sheet.querySelectorAll('*')]
						.filter(
							(element) =>
								element.scrollWidth > element.clientWidth + 1 &&
								['auto', 'scroll'].includes(getComputedStyle(element).overflowX),
						)
						.map((element) => element.className),
				),
			);
		await page.goto('/#/calendar?view=day');
		await page.getByRole('grid').first().getByRole('button').first().dblclick();
		const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
		await expect(dialog.getByLabel('Titel')).toBeVisible();
		await expect(dialog).toBeInViewport({ ratio: 1 });
		expect(await sideways()).toEqual([]);
		// Only the form scrolls: the buttons stay in view at the dialog's foot.
		await expect(dialog.getByRole('button', { name: 'Speichern' })).toBeInViewport({ ratio: 1 });
		await page.goto('/#/contacts?new=1');
		await expect(page.getByLabel('Vorname')).toBeVisible();
		expect(await sideways()).toEqual([]);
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

test.describe('Touch forms', () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

	test(
		'keeps the invoice and toast above the navigation when only the bottom inset changes',
		{ tag: ['@finance', '@shell', '@layout'] },
		async ({ page }) => {
			// A reduced-motion transition can still finish after the navigation is measured.
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await signIn(page);
			await page.goto('/#/finance/invoices/new');
			const nav = page.locator('[data-mobile-nav]');
			const actions = page.locator('[data-invoice-actions]');
			await expect(actions).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			// Change the padding and the minimum together, just as env(safe-area-inset-bottom) does.
			// The content box, viewport and scroll position stay the same.
			for (const inset of [0, 34, 0]) {
				await nav.evaluate((node, pixels) => {
					node.style.paddingBlockEnd = pixels + 'px';
					node.style.minBlockSize = 'calc(4rem + ' + pixels + 'px)';
				}, inset);
				await expect
					.poll(() =>
						actions.evaluate((bar) => {
							const nav = document.querySelector('[data-mobile-nav]')!.getBoundingClientRect();
							const { top, bottom } = bar.getBoundingClientRect();
							const lift = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--action-bar'));
							return Math.max(Math.abs(bottom - nav.top), Math.abs(lift - (Math.ceil(innerHeight - top) + 8)));
						}),
					)
					.toBeLessThanOrEqual(1);
			}
		},
	);

	test(
		'matches touch heights for plain fields, units and searchable filters',
		{ tag: '@finance' },
		async ({ page }) => {
			await signIn(page);
			await page.goto('/#/finance/invoices/new');
			const days = page.getByLabel('Zahlungsfrist', { exact: true });
			const price = page.getByLabel('Preis CHF').first();
			await expect(days).toHaveValue('30');
			for (const input of [days, price]) {
				await expect(input).toBeVisible();
				const box = await input.evaluate((node) => ({
					control: node.clientHeight,
					field: node.closest('[data-slot="input-group"]')?.getBoundingClientRect().height,
				}));
				expect(box.field).toBeGreaterThanOrEqual(40);
				expect(box.control).toBeGreaterThanOrEqual(38);
			}
			await price.tap();
			await expect(price).toBeFocused();

			await page.setViewportSize({ width: 720, height: 450 });
			await page.goto('/#/finance/expenses');
			const status = page.getByRole('combobox', { name: 'Status', exact: true });
			const category = page.getByRole('combobox', { name: 'Kategorie', exact: true });
			await expect(category).toBeVisible();
			const height = await status.evaluate((el) => el.clientHeight);
			expect(height).toBeGreaterThanOrEqual(38);
			expect(await category.evaluate((el) => el.clientHeight)).toBe(height);
			await category.tap();
			await expect(category).toHaveAttribute('aria-expanded', 'true');
		},
	);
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

test('shows an appointment in a sheet on a tap and opens it from there', { tag: '@calendar' }, async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
	const page = await context.newPage();
	await signIn(page);
	await page.goto('/#/calendar?view=day');
	const appointment = page.getByRole('grid').first().getByRole('button').first();
	// The block's second line names the person.
	const name = (await appointment.locator('span.block.font-semibold').first().textContent())?.trim() ?? '';
	const editor = page.getByRole('dialog', { name: 'Termin bearbeiten' });
	// A finger cannot hover: the tap shows the summary the mouse gets on hover, in a sheet named by the appointment.
	await appointment.tap();
	await expect(appointment).toHaveAttribute('aria-current', 'true');
	const peek = page.getByRole('dialog', { name });
	await expect(peek.getByText('Zuständig')).toBeVisible();
	await expect(editor).toBeHidden();
	// Closing it hands focus back without opening the hover card or widening the page.
	await page.keyboard.press('Escape');
	await expect(peek).toHaveCount(0);
	await page.waitForTimeout(800);
	await expect(page.getByRole('tooltip').filter({ visible: true })).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await appointment.tap();
	await peek.getByRole('button', { name: 'Öffnen' }).tap();
	await expect(editor.getByLabel('Titel')).toBeVisible();
	const date = editor.getByLabel('Datum', { exact: true });
	const start = editor.getByLabel('Von', { exact: true });
	const end = editor.getByLabel('Bis', { exact: true });
	for (const field of [date, start, end]) await expect(field).toBeInViewport({ ratio: 1 });
	expect((await date.boundingBox())!.y).toBeLessThan((await editor.getByLabel('Titel').boundingBox())!.y);
	await page.setViewportSize({ width: 320, height: 740 });
	await expect.poll(async () => (await start.boundingBox())!.width).toBeGreaterThan(144);
	expect((await end.boundingBox())!.y).toBeGreaterThan((await start.boundingBox())!.y);
	const footer = editor.locator('[data-slot="dialog-footer"]');
	await expect(footer.getByRole('button', { name: 'Löschen' })).toBeInViewport();
	await expect(footer.getByRole('button', { name: 'Speichern' })).toBeInViewport();
	// Read all three positions in the same animation frame while the dialog settles after resizing.
	const actions = footer.getByRole('button');
	await expect(actions).toHaveCount(3);
	const tops = await actions.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
	expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
	expect(
		await editor.locator('#appointment-form').evaluate((form) => {
			const body = form.parentElement!;
			return body.scrollWidth - body.clientWidth;
		}),
	).toBeLessThanOrEqual(1);
	await page.setViewportSize({ width: 390, height: 844 });
	await date.fill('2026-11-24');
	// A newly inserted conflict warning must leave both time inputs usable.
	await expect(editor.getByRole('alert').filter({ hasText: 'Überschneidung' })).toBeVisible();
	await expect(start).toBeVisible();
	await expect(end).toBeVisible();
	await start.fill('14:05');
	await start.blur();
	await expect(editor.getByText(/24. November 2026/)).toContainText('14:05');
	await editor.getByRole('button', { name: 'Speichern' }).tap();
	await expect(editor).toHaveCount(0);
	await page.goto('/#/calendar?view=week');
	await expect(
		page
			.getByRole('grid')
			.nth(1)
			.getByRole('button', { name: /^14:05/ })
			.first(),
	).toBeVisible();
	await context.close();
});

test(
	'gives the calendar the screen on a phone: one row of controls, zoom by pinch or density in «⋯»',
	{ tag: '@calendar' },
	async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await context.newPage();
		await signIn(page);
		for (const view of ['day', 'week']) {
			await page.goto(`/#/calendar?view=${view}`);
			const grid = page.locator('[data-zoom]');
			await expect(grid).toBeVisible();
			// The grid starts in the upper half of the screen.
			expect((await grid.boundingBox())!.y).toBeLessThan(422);
		}
		// The description waits behind the «i», as on every page.
		await expect(page.getByText('Termine, Einsätze und wer wann eingeteilt ist.')).toBeHidden();
		const grid = page.locator('[data-zoom]');
		await expect(grid).toHaveAttribute('data-zoom', '1');
		await page.getByRole('button', { name: 'Weitere Optionen' }).tap();
		await expect(page.getByRole('menuitem', { name: /^Online-Buchung/ })).toBeVisible();
		// The density stands for the zoom: «Komfort» stretches the day, «Standard» fits it into the window again.
		await page.getByRole('menuitemradio', { name: 'Komfort' }).tap();
		await expect(grid).toHaveAttribute('data-zoom', '1.75');
		await page.getByRole('menuitemradio', { name: 'Standard' }).tap();
		await expect(grid).toHaveAttribute('data-zoom', '1');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('menu')).toHaveCount(0);
		// Two fingers spread apart stretch the time axis.
		const box = (await grid.boundingBox())!;
		const x = box.x + box.width / 2;
		const y = box.y + 200;
		const cdp = await context.newCDPSession(page);
		const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', spread: number) =>
			cdp.send('Input.dispatchTouchEvent', {
				type,
				touchPoints:
					type === 'touchEnd'
						? []
						: [
								{ x, y: y - spread, id: 1 },
								{ x, y: y + spread, id: 2 },
							],
			});
		await touch('touchStart', 40);
		for (const spread of [50, 60, 70, 80]) await touch('touchMove', spread);
		await touch('touchEnd', 0);
		await expect.poll(async () => Number(await grid.getAttribute('data-zoom'))).toBeGreaterThan(1.5);
		await context.close();
	},
);

test(
	'edits contact points and addresses on a phone: forms and row menu stay inside the screen',
	{ tag: '@contacts' },
	async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await context.newPage();
		await signIn(page);
		await page.goto('/#/contacts?new=1');
		await page.getByLabel('Vorname').fill('Maximiliane-Henriette');
		await page.getByLabel('Nachname').fill('von Wattenwyl-Hoffmannsthal');
		await addContactField(page, 'E-Mail');
		await page
			.getByRole('textbox', { name: 'E-Mail' })
			.fill('maximiliane.henriette.von.wattenwyl@hoffmannsthal-treuhand.example.ch');
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Maximiliane-Henriette');
		/** Every control of `scope` lies inside the screen, left to right. */
		const inside = async (scope: Locator) => {
			const width = page.viewportSize()!.width;
			for (const control of await scope.locator('input, button, [role="combobox"], [role="menuitem"]').all()) {
				const box = (await control.boundingBox())!;
				expect(box.x).toBeGreaterThanOrEqual(0);
				expect(box.x + box.width).toBeLessThanOrEqual(width);
			}
		};

		// The form of a contact point, also with its error, at 390 and 320 px.
		await page.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).tap();
		const form = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
		await form.getByRole('textbox', { name: 'E-Mail' }).fill('keine-adresse');
		await form.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
		await expect(form.getByText('Bitte gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
		await inside(form);
		await page.setViewportSize({ width: 320, height: 700 });
		await inside(form);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
		await page.setViewportSize({ width: 390, height: 844 });
		await form.getByRole('combobox', { name: 'Kontext' }).tap();
		await page.getByRole('option', { name: 'Rechnung' }).tap();
		await form.getByRole('textbox', { name: 'E-Mail' }).fill('buchhaltung@hoffmannsthal-treuhand.example.ch');
		await form.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
		const row = page.getByRole('listitem').filter({ hasText: 'buchhaltung@hoffmannsthal-treuhand.example.ch' });
		await expect(row).toContainText('E-Mail · Rechnung');

		// A long address wraps beside the row's menu; the menu opens inside the screen.
		const actions = page.getByRole('button', { name: /^Aktionen für maximiliane/ });
		await inside(page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) }));
		await actions.tap();
		const menu = page.getByRole('menu');
		await expect(menu.getByRole('menuitem', { name: 'Bearbeiten' })).toBeVisible();
		await expect(menu.getByRole('menuitem', { name: 'Entfernen' })).toBeVisible();
		await inside(menu);
		await page.keyboard.press('Escape');

		// The form of an address.
		await addContactSection(page, 'Adresse');
		const address = page.getByRole('form', { name: 'Adresse hinzufügen' });
		await address.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
		await expect(address.getByText('Bitte mindestens Strasse, PLZ oder Ort angeben.')).toBeVisible();
		await inside(address);
		await address.getByLabel('Strasse').fill('Obere Hauptstrasse 127a');
		await address.getByLabel('PLZ').fill('2502');
		await address.getByLabel('Ort').fill('Biel/Bienne');
		await address.getByRole('button', { name: 'Hinzufügen', exact: true }).tap();
		await expect(
			page.getByRole('listitem').filter({ hasText: 'Obere Hauptstrasse 127a, 2502 Biel/Bienne' }),
		).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await context.close();
	},
);

test('shows one board column at a time on a phone', { tag: '@planner' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/#/planner');
	const columns = page.getByRole('group', { name: 'Spalten' });
	await expect(columns.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
	await columns.getByRole('button', { name: /^In Arbeit/ }).click();
	await expect(page.getByRole('heading', { level: 2, name: 'In Arbeit' })).toBeInViewport();
	await expect(columns.getByRole('button', { name: /^In Arbeit/ })).toHaveAttribute('aria-pressed', 'true');
	const selected = page
		.getByRole('heading', { level: 2, name: 'In Arbeit' })
		.locator('xpath=ancestor::*[@data-column]');
	await expect
		.poll(() =>
			selected.evaluate((node) =>
				Math.abs(node.getBoundingClientRect().left + node.clientWidth / 2 - window.innerWidth / 2),
			),
		)
		.toBeLessThan(3);
	await expect.poll(() => selected.evaluate((node) => node.clientWidth)).toBeGreaterThan(340);
	await page.getByRole('button', { name: 'Filter', exact: true }).last().click();
	await expect(page.getByRole('dialog').getByText('Alle Prioritäten')).toBeVisible();
	await page.keyboard.press('Escape');
	// By the due date, the tasks are a list by day: seven narrow columns would not fit the titles.
	await page.getByRole('tab', { name: 'Liste' }).click();
	await page
		.getByRole('group', { name: 'Zeitraum' })
		.filter({ visible: true })
		.getByRole('button', { name: 'Monat' })
		.click();
	await expect(page.getByRole('tabpanel').getByRole('button').filter({ hasText: 'Aufgabe' }).first()).toBeVisible();
});

test('swipes a mail to archive it and picks several with a long press', { tag: '@mail' }, async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
	const page = await context.newPage();
	await signIn(page);
	await page.goto('/#/mail');
	const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
	await expect(rows.first()).toBeVisible();
	const count = await rows.count();
	const touch = async (row: Locator, type: string, x: number, y: number) =>
		row.dispatchEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y });
	// Swiping left far enough archives the mail.
	const box = (await rows.first().boundingBox())!;
	const y = box.y + box.height / 2;
	await touch(rows.first(), 'pointerdown', box.x + box.width - 20, y);
	for (const step of [30, 80, 160, 240]) await touch(rows.first(), 'pointermove', box.x + box.width - 20 - step, y);
	await touch(rows.first(), 'pointerup', box.x + 20, y);
	await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
	await expect(rows).toHaveCount(count - 1);
	// A long press starts picking; a tap then adds another mail instead of opening it.
	const first = (await rows.first().boundingBox())!;
	await touch(rows.first(), 'pointerdown', first.x + 40, first.y + 10);
	await page.waitForTimeout(650);
	await touch(rows.first(), 'pointerup', first.x + 40, first.y + 10);
	const bar = page.getByRole('region', { name: 'Auswahl' });
	await expect(bar).toContainText('1 ausgewählt');
	await rows.nth(1).getByRole('button').first().tap();
	await expect(bar).toContainText('2 ausgewählt');
	await context.close();
});

test(
	'reads a mail on a phone with the actions at the bottom and refreshes the list by pulling',
	{ tag: '@mail' },
	async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await context.newPage();
		await signIn(page);
		await page.goto('/#/mail');
		const rows = page.getByRole('list', { name: 'Posteingang' }).getByRole('listitem');
		await expect(rows.first()).toBeVisible();
		const count = await rows.count();
		// Pulling the list down from the top refreshes it.
		const area = page.getByRole('list', { name: 'Posteingang' }).locator('..');
		const box = (await area.boundingBox())!;
		const at = (y: number) => [{ identifier: 1, clientX: box.x + 40, clientY: y }];
		await area.dispatchEvent('touchstart', { touches: at(box.y + 10) });
		await area.dispatchEvent('touchmove', { touches: at(box.y + 90) });
		await area.dispatchEvent('touchmove', { touches: at(box.y + 200) });
		await expect(page.getByRole('status').filter({ hasText: 'Zum Aktualisieren ziehen' })).toBeVisible();
		await area.dispatchEvent('touchend', { touches: [] });
		await expect(page.getByRole('status').filter({ hasText: /Aktualisieren|aktualisiert/ })).toHaveCount(0);

		await expect(rows).toHaveCount(count);
		await rows.first().getByRole('button').first().tap();
		const bar = page.getByRole('toolbar', { name: 'Aktionen für die Mail' });
		await expect(bar).toBeInViewport();
		await bar.getByRole('button', { name: 'Archivieren' }).tap();
		await expect(page.getByText('Verschoben nach Archiv')).toBeVisible();
		await expect(rows).toHaveCount(count - 1);
		await context.close();
	},
);

test(
	'lets a phone announce new mail per mailbox once notifications are allowed',
	{ tag: '@mail' },
	async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		await context.grantPermissions(['notifications']);
		const page = await context.newPage();
		await signIn(page);
		await page.goto('/#/settings/profile');
		await page.getByRole('switch', { name: 'Push-Mitteilungen auf dem Handy' }).tap();
		await expect(page.getByRole('group', { name: 'Mitteilungen für neue Mails' })).toBeVisible();
		await expect(page.getByRole('switch', { name: 'Alle übrigen Adressen' })).toBeChecked();
		await context.close();
	},
);

test.describe('calendar zoom on a touch screen', () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

	test('sets the density from «⋯» with finger-sized items', { tag: '@calendar' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=day');
		const grid = page.locator('[data-zoom]');
		// The density has no row of its own on a phone: it waits in «⋯», which stays open while choosing.
		await expect(page.getByRole('group', { name: 'Dichte' })).toBeHidden();
		await page.getByRole('button', { name: 'Weitere Optionen' }).tap();
		const comfort = page.getByRole('menuitemradio', { name: 'Komfort' });
		const standard = page.getByRole('menuitemradio', { name: 'Standard' });
		await expect(standard).toHaveAttribute('aria-checked', 'true');
		for (const item of [comfort, standard]) {
			await expect(item).toBeInViewport();
			// Measured once the menu has finished growing in.
			await expect.poll(async () => (await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
		}
		await comfort.tap();
		await expect(grid).toHaveAttribute('data-zoom', '1.75');
		await expect(comfort).toHaveAttribute('aria-checked', 'true');
		await standard.tap();
		await expect(grid).toHaveAttribute('data-zoom', '1');
	});
});

test.describe('touch planning', () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

	test(
		'fits the first three own visits above the phone navigation with touch controls',
		{ tag: ['@spitex', '@calendar', '@layout'] },
		async ({ page }) => {
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			await page.goto('/#/calendar?view=list&mine=1&date=2026-11-23');
			const visits = page.locator('main li').filter({ hasText: /\d+ min/ });
			const nav = page.getByRole('navigation', { name: 'Schnellnavigation' });
			const third = visits.nth(2);
			await expect(third).toContainText('Laura Egli');
			await expect(nav).toBeVisible();
			const limits = await nav.boundingBox();
			const box = await third.boundingBox();
			expect(box!.y + box!.height).toBeLessThanOrEqual(limits!.y);
			for (const target of ['Leistungen erfassen', 'Vitalwerte erfassen']) {
				// The third visit starts later. Only visits that have started offer recording.
				await expect(third.getByRole('button', { name: target })).toHaveCount(0);
				const action = visits.first().getByRole('button', { name: target });
				await expect(action).toBeVisible();
				expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
			}
			const contacts = third.getByRole('button', { name: /^Kontakte/ });
			expect((await contacts.boundingBox())!.height).toBeGreaterThanOrEqual(44);
			await contacts.tap();
			await expect(contacts).toHaveAttribute('aria-expanded', 'true');
		},
	);

	test('opens and collapses the visit list without hover', { tag: '@spitex' }, async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex');
		const hide = page.getByRole('button', { name: 'Offene Einsätze ausblenden' });
		await expect(hide).toHaveCSS('opacity', '1');
		const count = await page.locator('[data-open-count]').innerText();
		await hide.tap();
		const show = page.getByRole('button', { name: 'Offene Einsätze einblenden' });
		await expect(show).toHaveCSS('opacity', '1');
		await expect(show).toContainText(count);
		await show.tap();
		await expect(hide).toHaveAttribute('aria-expanded', 'true');
		await expect(page.getByText('Offene Einsätze', { exact: true }).first()).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		await page.setViewportSize({ width: 320, height: 800 });
		await hide.tap();
		await expect(show).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
	});

	test(
		'picks the day by tap and keeps the plan inside the screen',
		{ tag: ['@spitex', '@calendar', '@layout'] },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			const days = page.getByRole('group', { name: 'Woche' }).first();
			await days.getByRole('button').nth(2).tap();
			await expect(days.getByRole('button').nth(2)).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByRole('button', { name: 'Automatisch zuweisen' })).toBeVisible();
			// A fitting page can still have a scrolling week that hides the selected weekend.
			const buttons = days.getByRole('button');
			for (const width of [390, 768, 1024, 320]) {
				await page.setViewportSize({ width, height: 844 });
				await expect(buttons).toHaveCount(7);
				for (const day of await buttons.all()) await expect(day).toBeInViewport({ ratio: 1 });
				expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			}
			await buttons.last().tap();
			await expect(days.getByRole('button', { pressed: true })).toHaveText(/^So 29/);
			await page.getByRole('button', { name: 'Weiter', exact: true }).tap();
			await expect(days.getByRole('button', { pressed: true })).toHaveText(/^Mo 30/);
			await page.getByRole('button', { name: 'Zurück', exact: true }).tap();
			await expect(buttons.last()).toHaveAttribute('aria-pressed', 'true');
			await expect(days.getByRole('button', { pressed: true })).toBeInViewport({ ratio: 1 });
			await expect(buttons.first()).toBeInViewport({ ratio: 1 });
		},
	);

	test(
		"lists each person's visits on a phone, with nothing cut off, and opens a person in a sheet",
		{ tag: '@spitex' },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await page.goto('/#/spitex');
			// No time grid with blocks too small to read: one card per person with the day's visits as a list.
			await expect(page.getByRole('grid')).toHaveCount(0);
			const person = page.getByRole('region', { name: 'Daniel Moser' });
			await expect(person.getByRole('listitem').first()).toBeVisible();
			const cut = await person.evaluate(
				(card) =>
					[...card.querySelectorAll('li button span')].filter((span) => span.scrollWidth > span.clientWidth + 1).length,
			);
			expect(cut).toBe(0);
			// Tools in one row: the period, who is shown and «⋯» with printing and the week's load.
			await page.getByRole('button', { name: 'Weitere Optionen' }).tap();
			await expect(page.getByRole('menuitem', { name: 'Drucken / Exportieren' })).toBeVisible();
			await expect(page.getByRole('menuitem', { name: 'Wochenauslastung' })).toBeVisible();
			await page.keyboard.press('Escape');
			// The person opens with their day and week; a visit opens itself.
			await person.getByRole('button', { name: /Daniel Moser/ }).tap();
			const sheet = page.getByRole('dialog', { name: 'Daniel Moser' });
			await expect(sheet.getByText(/Tag: \d+:\d{2}[\s\S]+Woche: \d+:\d{2}/)).toBeVisible();
			await expect(sheet.getByRole('link', { name: 'Details zu Daniel Moser' })).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(sheet).toHaveCount(0);
			await person.getByRole('listitem').first().getByRole('button').tap();
			await expect(page.getByRole('dialog', { name: 'Termin bearbeiten' })).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		},
	);
});

test(
	'edits employment-scoped contact details and international addresses at 390 px',
	{ tag: '@contacts' },
	async ({ page }, info) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await signIn(page);
		await employmentEntryFlow(page, info);
	},
);

test(
	'edits employment-scoped contact details and international addresses at 320 px',
	{ tag: '@contacts' },
	async ({ page }, info) => {
		await page.setViewportSize({ width: 320, height: 700 });
		await signIn(page);
		await employmentEntryFlow(page, info);
	},
);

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
