import { expect, test, type Locator } from '@playwright/test';
import { signIn } from './helpers.ts';
import { layoutProblems } from './layout-probe.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the populated local workspace.');
test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

/** A tall control can hide a broken label even when every pixel is inside its card. */
async function expectOneLine(label: Locator) {
	const lines = await label.evaluate((element) => {
		const target =
			[...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) ?? element;
		const range = document.createRange();
		range.selectNodeContents(target);
		return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
	});
	expect(lines).toBe(1);
}

/** Check the hit area, including the padding outside a compact checkbox. */
async function expectTouchArea(control: Locator) {
	await expect(control).toBeInViewport({ ratio: 1 });
	const readable = await control.evaluate((element) => {
		const { x, y, width, height } = element.getBoundingClientRect();
		return [
			[0, 0],
			[0, -21],
			[0, 21],
			[-21, 0],
			[21, 0],
		].every(([dx, dy]) => {
			const hit = document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy);
			return !!hit && element.contains(hit);
		});
	});
	expect(readable).toBe(true);
}

test(
	'keeps selection separate from sorting and opening contacts on narrow phones',
	{ tag: ['@contacts', '@shell'] },
	async ({ page }) => {
		await signIn(page);
		const setup = page.locator('summary').filter({ hasText: /Schritten erledigt/ });
		await expect(setup).toBeVisible();
		await expectTouchArea(setup);
		await page.goto('/#/contacts');
		const all = page.getByRole('checkbox', { name: 'Alle auswählen', exact: true });
		const person = page.getByRole('checkbox', { name: 'Ursula Baumann auswählen', exact: true });
		const sort = page.getByRole('button', { name: 'Name', exact: true });
		await expect(person).toBeVisible();
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 780 });
			await expectTouchArea(all);
			await expectTouchArea(sort);
			await expectTouchArea(person);
			await sort.tap();
			await expect(person).not.toBeChecked();
			const box = await person.boundingBox();
			if (!box) throw Error('Missing selection control');
			await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + 20);
			await expect(person).toBeChecked();
			await expect(page).toHaveURL(/#\/contacts$/);
			await all.tap();
			await expect(all).toBeChecked();
			await all.tap();
			await expect(person).not.toBeChecked();
		}
		await page.getByRole('link', { name: 'Ursula Baumann', exact: true }).first().tap();
		await expect(page.getByRole('heading', { name: 'Ursula Baumann', exact: true })).toBeVisible();
	},
);

test(
	'opens one day from its date or appointment count above the navigation',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=calendar&unit=month&date=2026-11-24&types=appointments');
		const day = page.getByRole('button', { name: /^24\.11\.2026\b/ });
		const sunday = page.getByRole('button', { name: '06.12.2026', exact: true });
		const navigation = page.locator('[data-mobile-nav]');
		await expect(day).toHaveCount(1);
		await expect(day).toHaveAccessibleName(/^24\.11\.2026 · \d+ Termine?$/);
		await expect(day).toHaveAttribute('aria-current', 'true');
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(sunday).toBeInViewport({ ratio: 1 });
			const last = await sunday.boundingBox();
			const bar = await navigation.boundingBox();
			if (!last || !bar) throw Error('Missing calendar or navigation');
			expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
		}
		const box = await day.boundingBox();
		if (!box) throw Error('Missing selected day');
		// The count is just below the number, inside the same day target.
		await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height + 13);
		await expect(page).toHaveURL(/unit=day/);
		await expect(page).toHaveURL(/date=2026-11-24/);
		await expect(page).toHaveURL(/types=appointments/);
	},
);

test(
	'keeps the insurance checkbox under a tap as the filters open',
	{ tag: ['@spitex', '@contacts', '@layout'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
		await page.goto('/#/spitex/clients');
		await expect(page.getByRole('button', { name: /^Ohne nächsten Einsatz/ })).toBeVisible();
		await page.setViewportSize({ width: 390, height: 844 });
		// Aim as the sheet opens and send the tap once it has settled.
		const timing = await page.addStyleTag({ content: '[role=dialog] {animation-play-state: paused !important}' });
		const filter = page.getByRole('button', { name: /^Filter(,|$)/ }).first();
		await filter.tap();
		const sheet = page.getByRole('dialog');
		const insurance = sheet.getByRole('checkbox', { name: 'Fehlende Versicherungsangaben' });
		await expect(insurance).toBeVisible();
		const initial = await insurance.boundingBox();
		if (!initial) throw Error('Missing insurance filter');
		await sheet.evaluate((element) => element.getAnimations().forEach((animation) => animation.finish()));
		await timing.evaluate((node) => {
			node.parentNode?.removeChild(node);
		});
		await page.touchscreen.tap(initial.x + initial.width / 2, initial.y + initial.height / 2);
		await expect(insurance).toBeChecked();
		await expectTouchArea(insurance);
		const region = sheet.getByRole('checkbox', { name: 'Biel', exact: true });
		await expectTouchArea(region);
		await expect(region).not.toBeChecked();
		await sheet.getByRole('button', { name: 'Fertig', exact: true }).tap();
		await expect(filter).toHaveAccessibleName(/1 aktiv/);
	},
);

test('keeps the map action level with the appointment location', { tag: '@calendar' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=day');
	await page.getByRole('grid').first().getByRole('button').first().tap();
	const peek = page.getByRole('dialog');
	const map = peek.getByRole('link', { name: /in Google Maps öffnen/ });
	await expect(map).toHaveAttribute('target', '_blank');
	await expectTouchArea(map);
	const place = peek.getByText('Behandlungsraum 1', { exact: true });
	const label = peek.getByText('Ort', { exact: true });
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 740 });
		const centers = await Promise.all(
			[label, place, map].map((control) =>
				control.evaluate((element) => {
					const box = element.getBoundingClientRect();
					return box.top + box.height / 2;
				}),
			),
		);
		expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
	}
});

test('keeps a campaign name readable beside its menu on a narrow phone', { tag: '@mail' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 780 });
	await signIn(page);
	await page.goto('/#/mail/campaigns');
	const campaign = page.getByRole('link', { name: 'Winterprogramm', exact: true });
	const actions = page.getByRole('button', { name: 'Aktionen für «Winterprogramm»', exact: true });
	await expectTouchArea(actions);
	await expectTouchArea(campaign);
	await expectOneLine(campaign);
	await actions.tap();
	await expect(page.getByRole('menu')).toBeInViewport();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toBeHidden();
	await campaign.tap();
	await expect(page).toHaveURL(/#\/mail\/campaigns\/[^/?]+$/);
});

test('keeps the team menu beside the name and clear of inline edits', { tag: '@settings' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 780 });
	await signIn(page);
	await page.goto('/#/settings/team');
	const member = page.getByRole('row').filter({ hasText: 'Marco Bianchi' });
	const menu = member.getByRole('button', { name: 'Weitere Aktionen' });
	const name = member.getByRole('link', { name: 'Marco Bianchi' });
	const job = member.getByRole('button', { name: /^Funktion von Marco Bianchi ändern/ });
	await expectTouchArea(menu);
	await expectTouchArea(job);
	const nameBox = await name.boundingBox();
	const menuBox = await menu.boundingBox();
	if (!nameBox || !menuBox) throw Error('Missing member controls');
	expect(nameBox.y).toBeLessThan(menuBox.y + menuBox.height);
	expect(nameBox.y + nameBox.height).toBeGreaterThan(menuBox.y);
	await menu.tap();
	await expect(page.getByRole('menuitem', { name: 'Von allen Geräten abmelden' })).toBeInViewport();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toBeHidden();
	await name.tap();
	await expect(page).toHaveURL(/#\/team\/[^/?]+$/);
});

test('keeps adjacent module switches separate on a phone', { tag: '@settings' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/settings/billing');
	const mail = page.getByRole('switch', { name: 'Mail', exact: true });
	const finance = page.getByRole('switch', { name: 'Finanzen', exact: true });
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 780 });
		await mail.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		await expectTouchArea(mail);
		await expectTouchArea(finance);
	}
	await expect(mail).toBeChecked();
	await expect(finance).toBeChecked();
	const box = await mail.boundingBox();
	if (!box) throw Error('Missing mail switch');
	await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + 20);
	await expect(mail).toHaveAttribute('aria-checked', 'false');
	await expect(mail).toHaveAccessibleDescription(/Ausgeschaltet/);
	await expect(finance).toBeChecked();
	await mail.tap();
	await expect(mail).toBeChecked();
	await expect(mail).toHaveAccessibleDescription('');
});

test(
	'keeps the file sort labels and direction arrow separate at large text',
	{ tag: '@documents' },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 720 });
		await signIn(page);
		await page.goto('/#/documents');
		const sorter = (column: string) => page.getByRole('button', { name: 'Sortieren nach ' + column, exact: true });
		await expect(sorter('Name')).toBeVisible();
		await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
		for (const column of ['Hochgeladen', 'Name', 'Grösse']) {
			const sort = sorter(column);
			await sort.evaluate((element) => element.scrollIntoView({ block: 'center' }));
			await expectTouchArea(sort);
			await sort.tap();
			await expect(sort).toHaveAttribute('aria-pressed', 'true');
			await expect(sort.locator('svg')).toBeVisible();
		}
	},
);

for (const [width, height] of [
	[320, 640],
	[568, 320],
] as const) {
	test(
		`keeps contract selection and its preview in reach after a validation error at ${width} × ${height}`,
		{ tag: '@contracts' },
		async ({ page }) => {
			await page.setViewportSize({ width, height });
			await signIn(page);
			await page.goto('/#/contracts?tab=templates');
			const open = page.getByRole('button', { name: 'Vorlagenbibliothek', exact: true });
			await open.tap();
			const library = page.getByRole('dialog');
			const first = library.getByRole('checkbox', { name: 'Behandlungsvertrag', exact: true });
			const preview = library.getByRole('button', { name: /Vorschau.*Behandlungsvertrag/ });
			const submit = library.getByRole('button', { name: /Auswahl übernehmen/ });
			await expect(first).toBeVisible();
			await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
			// The template list scrolls inside the dialog. Hidden titles must not create another scroll range.
			const dialogOverflow = () => library.evaluate((node) => node.scrollHeight - node.clientHeight);
			await expect.poll(dialogOverflow).toBeLessThanOrEqual(1);
			await expectTouchArea(submit);
			await submit.tap();
			await expect(library.getByRole('alert')).toBeInViewport({ ratio: 1 });
			await expect(first).toBeFocused();
			await expectTouchArea(submit);
			await expect(library.getByRole('button', { name: 'Schliessen', exact: true })).toBeInViewport({ ratio: 1 });
			await expectTouchArea(first);
			await page.keyboard.press('Space');
			await expect(first).toBeChecked();
			await page.keyboard.press('Tab');
			await expect(preview).toBeFocused();
			await expectTouchArea(preview);
			await expectTouchArea(submit);
			await page.keyboard.press('Enter');
			await expect(preview).toHaveAttribute('aria-expanded', 'true');
			await expect.poll(dialogOverflow).toBeLessThanOrEqual(1);
			await expect(library.locator('fieldset :is(h3, p)').first()).toBeInViewport({ ratio: 1 });
			await expectTouchArea(preview);
			await page.keyboard.press('Escape');
			await expect(open).toBeFocused();
		},
	);
}

test(
	'keeps expense headings accessible and actions reachable with large text',
	{ tag: '@finance' },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await signIn(page);
		await page.goto('/#/finance/expenses');
		const table = page.getByRole('table');
		const expense = table
			.getByRole('row')
			.filter({ hasText: 'Miete Praxisräume' })
			.filter({ hasText: 'Offen' })
			.first();
		const label = expense.getByRole('button', { name: 'Miete Praxisräume', exact: true });
		const menu = expense.getByRole('button', { name: 'Aktionen für «Miete Praxisräume»' });
		await expect(label).toBeVisible();
		await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
		await label.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		await expect(table.getByRole('columnheader', { name: 'Betrag' })).toHaveCount(1);
		expect(await table.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
		await expectTouchArea(menu);
		await menu.tap();
		await expect(page.getByRole('menuitem', { name: 'Bearbeiten' })).toBeInViewport();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('menu')).toBeHidden();
		await label.tap();
		await expect(page.getByRole('dialog', { name: 'Ausgabe bearbeiten' })).toBeInViewport();
	},
);

test('keeps task checkboxes, removals and labels separate on a phone', { tag: '@planner' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await signIn(page);
	await page.locator('a[href*="/planner/"]').first().tap();
	const done = page.getByRole('checkbox', { name: 'Unterlagen zusammenstellen' });
	const next = page.getByRole('checkbox', { name: 'Mit Leitung abstimmen' });
	const remove = page.getByRole('listitem').filter({ has: next }).getByRole('button', { name: 'Löschen', exact: true });
	await expect(done).toBeChecked();
	await expect(next).not.toBeChecked();
	await next.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	await expect(remove).toHaveCSS('opacity', '1');
	for (const control of [done, next, remove]) await expectTouchArea(control);
	await next.tap();
	await expect(done).toBeChecked();
	await expect(next).toBeChecked();
	const tag = page.getByRole('button', { name: 'Schlagwort Team entfernen' });
	await tag.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	await expectTouchArea(tag);
	await tag.tap();
	await expect(tag).toBeHidden();
	await expect(next).toBeChecked();
});

test('keeps address actions together below the full value on a phone', { tag: '@contacts' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/contacts');
	await page.getByRole('link', { name: 'Luca Baumann', exact: true }).first().tap();
	const copy = page.getByRole('button', { name: '«Adresse · Privat» kopieren' });
	const edit = page.getByRole('button', { name: /Bearbeiten Adresse · Privat/ });
	const map = page.getByRole('link', { name: /Schützenweg.*Google Maps/ });
	const menu = page.getByRole('button', { name: /Aktionen für Schützenweg/ });
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 700 });
		await menu.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		const positions = [];
		for (const control of [copy, edit, map, menu]) {
			await expectTouchArea(control);
			const box = await control.boundingBox();
			if (!box) throw Error('Missing address action');
			positions.push(box.y + box.height / 2);
		}
		expect(Math.max(...positions) - Math.min(...positions)).toBeLessThan(2);
	}
	await menu.tap();
	await expect(page.getByRole('menuitem', { name: 'Bearbeiten' })).toBeInViewport();
	await page.keyboard.press('Escape');
	await expect(menu).toBeFocused();
	await edit.tap();
	await expect(page.getByRole('textbox', { name: /Strasse/ }).first()).toBeInViewport();
});

test('keeps notification switches separate on a phone', { tag: '@settings' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await signIn(page);
	await page.goto('/#/settings/profile');
	const email = page.getByRole('switch', { name: 'Per E-Mail', exact: true });
	const bell = page.getByRole('switch', { name: /Im Arbeitsbereich/ });
	const push = page.getByRole('switch', { name: /Push-Mitteilungen/ });
	await email.evaluate((element) => element.scrollIntoView({ block: 'center' }));
	for (const control of [bell, email, push]) await expectTouchArea(control);
	await expect(email).toBeChecked();
	await email.tap();
	await expect(email).not.toBeChecked();
	await expect(bell).toBeChecked();
	await expect(push).not.toBeChecked();
	await email.tap();
	await expect(email).toBeChecked();
});

test('keeps company numbers together with separate copy and edit actions', { tag: '@settings' }, async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 720 });
	await signIn(page);
	await page.goto('/#/settings');
	for (const label of ['MWST-Nummer', 'IBAN', 'QR-IBAN (optional)']) {
		const copy = page.getByRole('button', { name: '«' + label + '» kopieren', exact: true });
		const edit = page.getByRole('button', { name: 'Klicken zum Bearbeiten ' + label, exact: true });
		await copy.evaluate((element) => element.scrollIntoView({ block: 'center' }));
		await expectTouchArea(copy);
		await expectTouchArea(edit);
		const value = page.locator('[data-field-value]').filter({ has: copy }).getByRole('button').first();
		await expectOneLine(value);
	}
});

for (const [area, name, moduleTag] of [
	['media', 'Name der Bibliothek', '@media'],
	['booking', 'Benachrichtigungsadressen', '@booking'],
] as const) {
	test(
		'fits ' + area + ' settings in a narrow card at large text',
		{ tag: ['@settings', moduleTag, '@layout'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 });
			await signIn(page);
			await page.goto('/#/settings/' + area);
			const input = page.getByRole('textbox', { name });
			await expect(input).toBeVisible();
			await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
			await input.evaluate((element) => element.scrollIntoView({ block: 'center' }));
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await expectTouchArea(input);
			await input.tap();
			await expect(input).toBeFocused();
			await expect(input).toBeInViewport({ ratio: 1 });
		},
	);
}

test(
	'keeps the notifications and payment labels on one line at larger text',
	{ tag: ['@shell', '@finance', '@layout'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await signIn(page);
		await page.goto('/#/notifications');
		const alerts = page.locator('[data-mobile-nav] a[href$="/notifications"]');
		await expect(alerts).toHaveAttribute('aria-current', 'page');
		await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
		await expectOneLine(alerts);
		await page.goto('/#/finance/payments');
		const payments = page.getByRole('link', { name: 'Zahlungseingang', exact: true });
		await expect(payments).toBeInViewport();
		await expectOneLine(payments);
		await expect.poll(() => layoutProblems(page)).toEqual([]);
	},
);

test(
	'keeps email editing and the mail chooser separate with large type',
	{ tag: ['@contacts', '@mail', '@layout'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 720 });
		await signIn(page);
		await page.goto('/#/contacts');
		await page.getByRole('link', { name: 'Luca Baumann', exact: true }).first().tap();
		const mail = page.getByRole('button', { name: 'E-Mail an luca.baumann@example.ch schreiben' });
		const edit = page.getByRole('button', { name: 'Klicken zum Bearbeiten E-Mail · Privat' });
		const copy = page.getByRole('button', { name: '«E-Mail · Privat» kopieren' });
		await expect(mail).toBeVisible();
		await page.locator('html').evaluate((root) => root.style.setProperty('font-size', '20px'));
		await mail.evaluate((node) => node.scrollIntoView({ block: 'center' }));
		for (const button of [copy, edit, mail]) await expectTouchArea(button);
		await mail.tap();
		const dialog = page.getByRole('dialog', { name: 'E-Mail schreiben' });
		await expect(dialog).toBeInViewport();
		await expect.poll(() => layoutProblems(page)).toEqual([]);
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await edit.tap();
		const input = page.getByRole('textbox', { name: /E-Mail · Privat/ });
		await expect(input).toBeFocused();
		await expect(input).toHaveValue('luca.baumann@example.ch');
		await page.keyboard.press('Escape');
		await expect(input).toBeHidden();
	},
);

test(
	'keeps the row edge usable for long billing choices at phone widths',
	{ tag: ['@contacts', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/contacts');
		await page.getByRole('link', { name: 'Luca Baumann', exact: true }).first().tap();
		const row = page.locator('[data-inline-field="billingMode"]');
		const choice = row.getByRole('button', { name: /^Tiers / });
		const editor = row.getByRole('combobox', { name: 'Abrechnungsart' });
		const label = 'Tiers garant – Patient:in zahlt';
		await expect(choice).toHaveText(label);
		for (const [width, fontSize] of [
			[320, 16],
			[320, 20],
			[390, 16],
		] as const) {
			await page.setViewportSize({ width, height: 780 });
			await page
				.locator('html')
				.evaluate((element, size) => element.style.setProperty('font-size', size + 'px'), fontSize);
			await choice.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
			await expect(choice).toBeInViewport({ ratio: 1 });
			const { x, y, arrow } = await choice.evaluate((element) => {
				const field = element.closest('[data-inline-field]')!.getBoundingClientRect();
				const button = element.getBoundingClientRect();
				return {
					x: field.right - 21,
					y: button.y + button.height / 2,
					arrow: element.querySelector('svg')!.getBoundingClientRect().width,
				};
			});
			expect(arrow).toBeGreaterThanOrEqual(16);
			await page.touchscreen.tap(x, y);
			await expect(editor).toBeFocused();
			await expect(row.getByText(label, { exact: true }).filter({ visible: true })).toBeInViewport({ ratio: 1 });
			await expectTouchArea(editor);
			await editor.press('Escape');
			await expect(choice).toHaveText(label);
		}
		await choice.tap();
		await editor.selectOption('tiers_payant');
		await expect(choice).toHaveText('Tiers payant – Versicherung zahlt');
		await choice.tap();
		await editor.selectOption({ label });
		await expect(choice).toHaveText(label);
	},
);
