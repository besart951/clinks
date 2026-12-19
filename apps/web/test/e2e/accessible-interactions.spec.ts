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
