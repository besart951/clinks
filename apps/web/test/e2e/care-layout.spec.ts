import { expect, test } from '@playwright/test';
import { failOnCspViolations } from './csp-guard.ts';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the populated Physio and Spitex demo workspaces.');
failOnCspViolations();

test('keeps native date and time fields legible in the narrow Physio forms', { tag: '@physio' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/physio');
	await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
	await page.setViewportSize({ width: 320, height: 710 });
	for (const [action, fields] of [
		['Serie planen', ['Erster Tag', 'Uhrzeit']],
		['Neue Verordnung', ['Ausgestellt am', 'Gültig bis']],
	] as const) {
		// The file shows one primary action; the others are in its ⋯ menu.
		const direct = page.getByRole('main').getByRole('button', { name: action, exact: true }).first();
		if (await direct.isVisible()) await direct.click();
		else {
			await page.getByRole('button', { name: 'Aktionen für «Giuseppe Hofer»' }).click();
			await page.getByRole('menuitem', { name: action, exact: true }).click();
		}
		const dialog = page.getByRole('dialog', { name: action });
		await expect(dialog).toBeVisible();
		const first = (await dialog.getByLabel(fields[0]).boundingBox())!;
		const second = (await dialog.getByLabel(fields[1]).boundingBox())!;
		expect(first.width).toBeGreaterThan(144);
		expect(second.width).toBeGreaterThan(144);
		expect(first.y + first.height).toBeLessThanOrEqual(second.y);
		await dialog.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(dialog).toBeHidden();
	}
});

test('names the phone report actions and separates the team period controls', { tag: '@spitex' }, async ({ page }) => {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.setViewportSize({ width: 320, height: 710 });
	for (const route of ['/visits', '/spitex']) {
		await page.goto('/#' + route);
		// The planning keeps it in «⋯» with its other tools; the own visits show it as a button.
		if (route === '/spitex') {
			await page.getByRole('button', { name: 'Weitere Optionen' }).click();
			await page.getByRole('menuitem', { name: 'Drucken / Exportieren' }).click();
		} else await page.getByRole('button', { name: 'Drucken / Exportieren' }).click();
		const dialog = page.getByRole('dialog', { name: 'Drucken / Exportieren' });
		await expect(dialog).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
	}

	// On a phone the plan lists each person; their sheet leads on to their page.
	await page
		.getByRole('button', { name: /^Fatma Yilmaz/ })
		.first()
		.click();
	await page
		.getByRole('dialog', { name: 'Fatma Yilmaz' })
		.getByRole('link', { name: 'Details zu Fatma Yilmaz' })
		.click();
	await expect(page.getByRole('heading', { name: 'Fatma Yilmaz' })).toBeVisible();
	const previous = page.getByRole('button', { name: 'Zurück', exact: true });
	const picker = page.getByRole('button', { name: /Datum wählen/ });
	const next = page.getByRole('button', { name: 'Weiter', exact: true });
	// Measured once the page has settled: the period controls sit side by side, in order.
	await expect
		.poll(async () => {
			const [left, middle, right] = await Promise.all([previous, picker, next].map((control) => control.boundingBox()));
			return !!left && !!middle && !!right && left.x + left.width <= middle.x && middle.x + middle.width <= right.x;
		})
		.toBe(true);
	await picker.click();
	await expect(page.getByRole('dialog', { name: 'Datum wählen' })).toBeVisible();
});

test('lists treatments by the patient and visits by the client', { tag: ['@calendar', '@shell'] }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/calendar?date=2026-11-23');
	// A block starts with the time and the patient; the service and activity follow, never the other way round.
	const block = page.locator('main button[aria-label^="08:"]').first();
	await expect(block).toHaveAttribute('aria-label', /^\d\d:\d\d–\d\d:\d\d [A-ZÄÖÜ][^,]+ [^,]+, /);
	await expect(block).not.toContainText('Physiotherapie');
});

test(
	'shows care staff the client of each visit on the start page and in their visits',
	{ tag: ['@spitex', '@shell'] },
	async ({ page }) => {
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		await expect(page.locator('main').getByText('Giuseppe Brunner').first()).toBeVisible();
		await expect(page.getByText('Spitex-Einsatz')).toHaveCount(0);
		await page.goto('/#/visits');
		const card = page.locator('main li').filter({ hasText: 'Giuseppe Brunner' }).first();
		await expect(card).toContainText('Abklärung');
		await expect(card).not.toContainText('Giuseppe Brunner ·');
	},
);

for (const width of [390, 1440]) {
	test(
		`shows the own visits at a glance at ${width}px: three on a phone's first screen, two side by side on a desktop`,
		{ tag: ['@spitex'] },
		async ({ page }) => {
			await page.setViewportSize({ width, height: 844 });
			await signIn(page, 'daniel.moser@spitex-seeland.ch');
			await page.goto('/#/visits?week=2026-11-16');
			const visits = page.locator('main li').filter({ hasText: /\d+ min/ });
			await expect(visits.nth(2)).toBeVisible();
			if (width < 768) {
				// The third visit ends above the bottom bar of the first screen.
				const bar = (await page.getByRole('navigation', { name: 'Schnellnavigation' }).boundingBox())!;
				const third = (await visits.nth(2).boundingBox())!;
				expect(third.y + third.height).toBeLessThanOrEqual(bar.y);
			} else {
				const [first, second] = await Promise.all([visits.nth(0).boundingBox(), visits.nth(1).boundingBox()]);
				expect(Math.abs(first!.y - second!.y)).toBeLessThan(2);
			}
			// Time, client, service, address and the two records; the contacts open on demand.
			const card = visits.first();
			await expect(card.getByRole('button', { name: 'Leistungen erfassen' })).toBeVisible();
			await expect(card.getByRole('button', { name: 'Vitalwerte erfassen' })).toBeVisible();
			const toggle = card.getByRole('button', { name: /^Kontakte/ });
			await expect(toggle).toHaveAttribute('aria-expanded', 'false');
			await toggle.click();
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect(card.getByRole('link', { name: /anrufen/ }).first()).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
		},
	);
}

test('keeps the patients’ warnings in view as cards on a phone', { tag: '@physio' }, async ({ page }) => {
	await signIn(page);
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/#/physio');
		const table = page.getByRole('region', { name: 'Patient:innen' });
		const warning = table.locator('td[data-kind="warning"]').filter({ hasText: /\S/ }).first();
		await expect(warning).toBeVisible();
		const row = warning.locator('xpath=ancestor::tr[1]');
		const box = (await row.boundingBox())!;
		expect(box.x + box.width).toBeLessThanOrEqual(width);
		// The column headings give way to labels inside the card.
		await expect(table.locator('thead')).toBeVisible({ visible: width > 640 });
	}
});

test(
	'opens shortened notes and the code legend by tap and keyboard',
	{ tag: ['@spitex', '@finance'] },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await page.goto('/#/spitex/clients');
		const note = page.getByRole('button', { name: /^Notiz zu / }).first();
		await note.click();
		await expect(page.getByRole('tooltip')).toBeVisible();
		// The tap shows the note and does not open the client.
		await expect(page).toHaveURL(/#\/spitex\/clients$/);
		await page.keyboard.press('Escape');
		await page.goto('/#/spitex/services');
		await page
			.getByRole('button', { name: /^Verordnet nach Kategorie: / })
			.first()
			.focus();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('tooltip')).toContainText(/Std\./);
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Physio' }).click();
		await page.goto('/#/finance/reports');
		await page.getByText('Werte als Tabelle').click();
		await expect(page.getByRole('table', { name: /Monat/ }).getByRole('row').nth(1)).toBeVisible();
	},
);

test('keeps an empty documents section closed and opens it with its «+»', { tag: '@physio' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/physio');
	await page.getByRole('link', { name: 'Giuseppe Hofer' }).click();
	const heading = page.getByRole('button', { name: 'Dokumente', exact: true });
	await expect(heading).toHaveAttribute('aria-expanded', 'false');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Dokument hinzufügen' }).click();
	await chooser;
	await expect(heading).toHaveAttribute('aria-expanded', 'true');
});
