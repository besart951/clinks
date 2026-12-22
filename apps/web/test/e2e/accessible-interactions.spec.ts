import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');

test(
	'uses one tab stop per calendar track and keeps the preview inside a narrow window',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=calendar&unit=day&date=2026-11-24');
		const track = page
			.locator('[data-grid-column]')
			.filter({ has: page.getByRole('gridcell') })
			.first();
		const entries = track.getByRole('gridcell').getByRole('button');
		const first = entries.first();
		await expect(entries.nth(1)).toBeVisible();
		await expect(track.locator('button[tabindex="0"]')).toHaveCount(1);
		await first.focus();
		await first.press('ArrowDown');
		await expect(entries.nth(1)).toBeFocused();
		await entries.nth(1).press('End');
		await expect(entries.last()).toBeFocused();
		await entries.last().press('Home');
		await expect(first).toBeFocused();
		await first.press('Tab');
		await expect(track.locator(':focus')).toHaveCount(0);
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await first.hover();
			const preview = page.getByRole('tooltip');
			await expect(preview).toBeVisible();
			await expect(preview).toBeInViewport({ ratio: 0.99 });
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
			await page.keyboard.press('Escape');
			await page.mouse.move(1, 1, { steps: 8 });
			await expect(preview).toBeHidden();
		}
	},
);
test('links the search field to live results with a keyboard selection', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	await page.keyboard.press('Control+k');
	const dialog = page.getByRole('dialog');
	const input = dialog.getByRole('combobox');
	await expect(input).toBeFocused();
	await input.fill('Anna');
	const matches = dialog.getByRole('option');
	await expect(matches.first()).toBeVisible();
	await expect(dialog.getByRole('listbox', { name: 'Suchen' })).toBeVisible();
	await expect
		.poll(() =>
			input.evaluate((el) => {
				const controlled = document.getElementById(el.getAttribute('aria-controls') ?? '');
				return Boolean(controlled?.querySelector('[role=option]'));
			}),
		)
		.toBe(true);
	await input.press('ArrowDown');
	await expect
		.poll(() =>
			input.evaluate((el) => {
				const id = el.getAttribute('aria-activedescendant');
				return id && document.getElementById(id)?.getAttribute('role');
			}),
		)
		.toBe('option');
	await input.press('Escape');
	await expect(dialog).toBeHidden();
});

test(
	'keeps the calendar picker attached when zoom changes the active toolbar',
	{ tag: '@calendar' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=calendar&unit=week');
		const jump = page.getByRole('button', { name: /Datum wählen/ });
		const picker = page.getByRole('dialog', { name: 'Datum wählen' });
		for (const [width, height] of [
			[1440, 900],
			[720, 450],
			[320, 700],
			[1024, 900],
		]) {
			await page.setViewportSize({ width, height });
			await expect(jump).toHaveCount(1);
			if (!(await picker.isVisible())) await jump.click();
			await expect(picker).toBeInViewport({ ratio: 0.99 });
			await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		}
		await page.keyboard.press('Escape');
		await expect(picker).toBeHidden();
	},
);

test(
	'tab enters the selected mobile board column and follows a keyboard move',
	{ tag: ['@planner', '@calendar'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/calendar?view=board&types=tasks');
		const active = page.getByRole('button', { name: /^In Arbeit/ });
		await active.click();
		await expect(active).toHaveAttribute('aria-pressed', 'true');
		await page
			.getByRole('button', { name: /^Erledigt/ })
			.last()
			.focus();
		await page.keyboard.press('Tab');
		const column = page.getByRole('region', { name: 'In Arbeit' });
		await expect(column.getByRole('button', { name: /hinzufügen/ })).toBeFocused();
		await page.keyboard.press('Tab');
		const card = column.locator('[data-card] button').first();
		await expect(card).toBeFocused();
		await expect(card).toBeInViewport({ ratio: 0.95 });
		await card.press('Alt+ArrowLeft');
		const moved = page.getByRole('region', { name: 'Zu erledigen' }).locator('[data-card] button:focus');
		await expect(moved).toBeInViewport({ ratio: 0.95 });
		await expect(moved).toHaveAttribute('tabindex', '0');
		await page.setViewportSize({ width: 1440, height: 900 });
		await expect(page.locator('[data-column] button[tabindex="-1"]')).toHaveCount(0);
	},
);

test('keeps all six calendar weeks visible with large appointment targets', { tag: '@calendar' }, async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await signIn(page);
	await page.goto('/#/calendar?view=calendar&unit=month&date=2026-11-24&types=appointments');
	const day = page.locator('button[aria-label]').filter({ hasText: /^30$/ }).first();
	await expect(day).toBeInViewport();
	const appointments = page
		.getByRole('main')
		.getByRole('listitem')
		.getByRole('button')
		.filter({ hasText: /\d\d:\d\d/ });
	await expect(appointments.first()).toBeVisible();
	await expect(appointments.last()).toBeInViewport({ ratio: 1 });
	expect(
		await appointments.evaluateAll((nodes) => nodes.every((node) => node.getBoundingClientRect().height >= 24)),
	).toBe(true);
	const more = page.getByRole('button', { name: /\+\d+ weitere$/ }).first();
	await expect(more).toBeVisible();
	for (const width of [320, 390, 768, 1024, 1440]) {
		await page.setViewportSize({ width, height: 900 });
		const hide = page.getByRole('button', { name: /^«.+» ausblenden$/ });
		await expect(hide).toHaveCount(7);
		expect(
			await hide.evaluateAll((buttons) =>
				buttons.every((btn) => {
					const label = btn.previousElementSibling?.getBoundingClientRect();
					const icon = btn.getBoundingClientRect();
					return label && (icon.left >= label.right || icon.top >= label.bottom);
				}),
			),
		).toBe(true);
	}
	await more.click();
	await expect(page.locator('[data-grid-column]').first()).toBeVisible();
});

test(
	'keeps the demo panel inside a short viewport before and after cancelling a reset',
	{ tag: '@shell' },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 720, height: 450 });
		await page.getByRole('button', { name: 'Seitenleiste ein- oder ausblenden' }).click();
		await page.getByRole('button', { name: 'Entwicklermenü' }).click();
		const panel = page.locator('[data-slot=popover-content]').filter({ hasText: 'Offline simulieren' });
		await expect(panel).toBeInViewport({ ratio: 0.99 });
		const reset = panel.getByRole('button', { name: 'Demo-Daten zurücksetzen' });
		await reset.click();
		const confirm = page.getByRole('dialog', { name: 'Demo-Daten zurücksetzen?', exact: true });
		await expect(confirm).toBeInViewport({ ratio: 0.99 });
		await confirm.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(confirm).toBeHidden();
		await expect(panel).toBeInViewport({ ratio: 0.99 });
		await expect(reset).toBeInViewport({ ratio: 0.95 });
	},
);

test('wraps the access explanation inside the weekly workload table', { tag: '@spitex' }, async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	await page.getByRole('button', { name: 'Weitere Optionen' }).filter({ visible: true }).click();
	await page.getByRole('menuitem', { name: 'Wochenauslastung' }).click();
	const load = page.getByRole('dialog', { name: /Auslastung der Woche/ });
	const region = load.getByRole('region');
	await region.focus();
	await expect(region).toBeFocused();
	const explain = load.locator('button[popovertarget]').first();
	const tip = load.getByRole('tooltip').filter({ hasText: /eigene Rolle/ });
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 700],
	]) {
		await page.setViewportSize({ width, height });
		await explain.click();
		await expect(tip).toBeVisible();
		await expect(tip).toBeInViewport({ ratio: 0.99 });
		expect(
			await tip.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1),
		).toBe(true);
		if (width === 1440) {
			await page.setViewportSize({ width: 320, height: 700 });
			await expect(explain).not.toBeInViewport();
		} else {
			await page.keyboard.press('Escape');
		}
		await expect(tip).toBeHidden();
		if (width !== 1440) {
			// Keep the pointer on the trigger beyond its native 300 ms interest delay.
			await page.waitForTimeout(450);
			await expect(tip).toBeHidden();
			await explain.click();
			await expect(tip).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(tip).toBeHidden();
		}
		await expect(load).toBeVisible();
	}
});

test(
	'uses the available width for the media sales explanation near the right edge',
	{ tag: ['@settings', '@media'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		const trigger = page.getByRole('button', { name: 'Mehr zu «Neue Verkäufe erlauben»' });
		for (const width of [320, 390]) {
			await page.setViewportSize({ width, height: 844 });
			await trigger.click();
			const tip = page.getByRole('tooltip');
			await expect(tip).toContainText('bereits bezahlten Zugänge');
			await expect(tip).toBeInViewport({ ratio: 0.99 });
			await expect.poll(() => tip.evaluate((el) => el.clientWidth)).toBeGreaterThan(230);
			await page.keyboard.press('Escape');
			await expect(tip).toBeHidden();
		}
	},
);

test('moves from the calendar tab to a visible toolbar control on a phone', { tag: '@calendar' }, async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page);
	await page.goto('/#/calendar?view=calendar&unit=day&date=2026-11-24');
	const current = page.getByRole('tab', { name: 'Kalender', selected: true });
	const previous = page.getByRole('tabpanel').getByRole('button', { name: 'Zurück', exact: true });
	await expect(previous).toBeVisible();
	await current.press('Tab');
	await expect(previous).toBeFocused();
	await expect(previous).toBeInViewport({ ratio: 1 });
	await page.emulateMedia({ forcedColors: 'active' });
	await expect(previous).toHaveCSS('outline-style', 'solid');
	await expect(previous).toHaveCSS('outline-width', '2px');
	await previous.press('Shift+Tab');
	await expect(current).toBeFocused();
});

test('shows a keyboard focus indicator on the selected help panel', { tag: '@shell' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/help');
	const activeTab = page.getByRole('tab', { selected: true });
	await activeTab.press('Tab');
	const panel = page.getByRole('tabpanel');
	await expect(panel).toBeFocused();
	await expect(panel).toHaveCSS('outline-style', 'solid');
	await expect(panel).toHaveCSS('outline-width', '2px');
});

test.describe('compact calendar actions', () => {
	test.use({ hasTouch: true, viewport: { width: 320, height: 844 } });

	test('leaves every tab and the final Sunday available to touch', { tag: '@calendar' }, async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=calendar&unit=month&date=2026-11-24&types=appointments');
		const sunday = page.getByRole('button', { name: '06.12.2026', exact: true });
		const tabs = page.getByRole('tablist', { name: 'Ansicht' });
		const add = page.getByRole('button', { name: 'Neuer Termin', exact: true });
		await expect(sunday).toBeVisible();
		for (const width of [320, 360, 390]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(add).toBeInViewport({ ratio: 1 });
			await expect(sunday).toBeInViewport({ ratio: 1 });
			await expect.poll(() => tabs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
			await sunday.tap({ trial: true });
		}
		await sunday.tap();
		await expect(page).toHaveURL(/date=2026-12-06/);
		await expect(page).toHaveURL(/unit=day/);
		await expect(page).toHaveURL(/types=appointments/);
		await page.reload();
		await expect(page.getByRole('button', { name: 'Sonntag, 6. Dezember', pressed: true })).toBeVisible();
		await add.tap();
		await expect(page.getByRole('dialog', { name: 'Neuer Termin' })).toBeVisible();
		await expect(page.locator('#a-date')).toHaveValue('2026-12-06');
	});

	test(
		'opens a task from the board header without covering column actions',
		{ tag: ['@calendar', '@planner'] },
		async ({ page }) => {
			await page.setViewportSize({ width: 720, height: 450 });
			await signIn(page);
			await page.goto('/#/calendar?view=board&types=tasks');
			const add = page.getByRole('button', { name: 'Neue Aufgabe', exact: true });
			const column = page.getByRole('button', { name: 'Aufgabe in «Ideen» hinzufügen', exact: true });
			await expect(column).toBeVisible();
			await expect(
				page.getByRole('main').locator('header').getByRole('button', { name: 'Neue Aufgabe', exact: true }),
			).toBeInViewport({ ratio: 1 });
			await column.tap({ trial: true });
			await add.tap();
			await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toBeVisible();
		},
	);
});

test('keeps a new date and axis in the link when switching calendar views', { tag: '@calendar' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?view=calendar&unit=day&date=2026-11-24&types=appointments');
	await page.getByRole('button', { name: 'Weiter', exact: true }).click();
	await expect(page).toHaveURL(/date=2026-11-25/);
	await page.getByRole('button', { name: 'Zeit von links nach rechts', exact: true }).click();
	await expect(page).toHaveURL(/axis=horizontal/);
	await expect(page).toHaveURL(/date=2026-11-25/);
	await page.getByRole('tab', { name: 'Liste', exact: true }).click();
	await expect(page).toHaveURL(/view=list/);
	await expect(page).toHaveURL(/axis=horizontal/);
	await page.getByRole('tab', { name: 'Kalender', exact: true }).click();
	await expect(page).toHaveURL(/view=calendar/);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Zeit von links nach rechts', pressed: true })).toBeVisible();
	await expect(page).toHaveURL(/date=2026-11-25/);
	await expect(page).toHaveURL(/types=appointments/);
});

test(
	'leaves room for the team date and its picker away from today',
	{ tag: ['@calendar', '@spitex'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex?date=2026-09-30');
		const jump = page.getByRole('button', { name: /Datum wählen/ });
		const staff = page.getByRole('button', { name: /Mitarbeitende .*von/ });
		for (const width of [390, 320, 768, 320]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(staff).toHaveCount(1);
			await expect(staff).toBeInViewport();
			if (width < 768) {
				await expect(jump).toHaveAccessibleName(/30.*September.*Datum wählen/);
				await expect(jump).toBeInViewport();
				await expect.poll(() => jump.evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(44);
				await expect
					.poll(() =>
						jump
							.locator('[aria-live]')
							.evaluate((el) => Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight)),
					)
					.toBeLessThanOrEqual(1);
			}
		}
		await staff.click();
		await expect(page.getByRole('menuitemcheckbox').first()).toBeVisible();
		await page.keyboard.press('Escape');
		await jump.click();
		await expect(page.getByRole('dialog', { name: 'Datum wählen' })).toBeInViewport();
	},
);

test(
	'fits the field switch and the new appointment action on one line in both languages',
	{ tag: ['@calendar', '@shell', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/calendar?view=calendar&unit=month&date=2026-11-24&types=appointments');
		for (const [name, field, create] of [
			['Kalender', 'Fachbereich', 'Neuer Termin'],
			['Calendar', 'Field', 'New appointment'],
		] as const) {
			if (name === 'Calendar') {
				await page.setViewportSize({ width: 1440, height: 900 });
				await page.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
				await page.getByRole('menuitemradio', { name: 'English' }).click();
			}
			const title = page.getByRole('heading', { name, level: 1, exact: true });
			const fields = page.getByRole('group', { name: field, exact: true });
			const add = page.getByRole('button', { name: create, exact: true });
			for (const width of [320, 340, 360, 390]) {
				await page.setViewportSize({ width, height: 844 });
				await expect(title).toBeVisible();
				await expect(fields).toBeInViewport({ ratio: 1 });
				await expect(add).toBeInViewport({ ratio: 1 });
				await expect
					.poll(
						async () => {
							const [heading, choices, action] = await Promise.all([title, fields, add].map((el) => el.boundingBox()));
							if (!heading || !choices || !action) return false;
							const center = heading.y + heading.height / 2;
							return (
								heading.x + heading.width <= choices.x &&
								choices.x + choices.width <= action.x &&
								Math.abs(choices.y + choices.height / 2 - center) < 2 &&
								Math.abs(action.y + action.height / 2 - center) < 2
							);
						},
						{ message: name + ' at ' + width + 'px' },
					)
					.toBe(true);
				const widths = await fields
					.getByRole('button')
					.evaluateAll((buttons) => buttons.map((button) => button.clientWidth));
				expect(widths).toHaveLength(2);
				expect(Math.min(...widths)).toBeGreaterThanOrEqual(36);
			}
		}
	},
);

test(
	'keeps the AM and PM markers beside each time in the home care plan',
	{ tag: ['@calendar', '@spitex', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex?date=2026-11-23');
		await page.getByRole('button', { name: 'Sprachen: Deutsch (Schweiz)' }).click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		const times = page.locator('button time[datetime]').filter({ hasText: /[AP]M/ });
		for (const width of [320, 390, 720]) {
			await page.setViewportSize({ width, height: 844 });
			await expect(times.first()).toBeVisible();
			await expect(times.filter({ hasText: 'PM' }).first()).toBeVisible();
			await expect
				.poll(() =>
					times.evaluateAll((fields) =>
						fields.every(
							(el) =>
								el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1 &&
								el.scrollWidth <= el.clientWidth + 1,
						),
					),
				)
				.toBe(true);
		}
	},
);

test(
	'keeps the access preview above the sticky editor actions when tabbing on a tablet',
	{ tag: ['@media', '@layout'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 768, height: 1024 });
		await page.goto('/#/media/physio');
		await page.getByRole('button', { name: 'Videos verwalten' }).click();
		await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
		await page
			.getByRole('option', { name: /Beweglichkeit/ })
			.first()
			.click();
		const preview = page.locator('summary', { hasText: 'Zugriffsvorschau' });
		await expect(preview).toBeVisible();

		// Place the next tab stop inside the viewport but behind the sticky footer.
		const height = await preview.evaluate((el) => Math.ceil(el.getBoundingClientRect().bottom + scrollY) + 10);
		await page.setViewportSize({ width: 768, height });
		await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
		const lastSwitch = page.getByRole('switch', { name: 'Für Pakete und Abos geeignet' });
		await lastSwitch.focus();
		await page.keyboard.press('Tab');
		await expect(preview).toBeFocused();
		await expect
			.poll(() =>
				preview.evaluate((el) => {
					const r = el.getBoundingClientRect();
					return [r.top + 3, r.bottom - 3].every((y) =>
						el.contains(document.elementFromPoint(r.left + r.width / 2, y)),
					);
				}),
			)
			.toBe(true);
	},
);
