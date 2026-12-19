import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');
test.use({ timezoneId: 'Europe/Zurich' });

test(
	'stamps, adds time and expenses, hands in the week and approves a colleague’s',
	{ tag: '@time' },
	async ({ page }) => {
		// `signIn` fixes the clock: Monday, 23 November 2026, 10:00.
		await signIn(page);
		await page.goto('/#/time');
		// Clocked out is the normal state: only a running clock or a break shows a status.
		const status = page.getByText(/Eingestempelt seit|In Pause seit/).first();
		await expect(status).toHaveCount(0);

		await page.getByRole('button', { name: 'Einstempeln' }).click();
		await expect(status).toHaveText('Eingestempelt seit 10:00');
		await page.clock.runFor(30 * 60_000);
		await page.getByRole('button', { name: 'Pause', exact: true }).click();
		await expect(status).toHaveText('In Pause seit 10:30');
		await page.getByRole('button', { name: 'Weiterarbeiten' }).click();
		await page.getByRole('button', { name: 'Ausstempeln' }).click();
		await expect(status).toHaveCount(0);
		const times = page
			.getByRole('region', { name: 'Zeiten' })
			.or(page.locator('section[aria-labelledby="time-blocks"]'));
		await expect(times.getByText(/^10:00 – 10:30$/)).toBeVisible();

		// A block that was not stamped, then an expense.
		await page.getByRole('button', { name: 'Zeitblock nachtragen' }).click();
		await page.getByLabel('Von').fill('13:00');
		await page.getByLabel('Bis').fill('15:15');
		await page.getByLabel('Einsatz oder Notiz').fill('Tour Nord');
		await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		await expect(times.getByText('13:00 – 15:15')).toBeVisible();
		// Expenses, surcharges and a note share one «Hinzufügen ▾»; the chosen form takes the focus.
		await page.getByRole('button', { name: 'Hinzufügen: Spesen, Zuschlag oder Notiz' }).click();
		await page.getByRole('menuitem', { name: 'Spesen' }).click();
		await expect(page.getByRole('form', { name: 'Spesen' }).getByLabel('Bezeichnung')).toBeFocused();
		await page.getByLabel('Bezeichnung').fill('Parkhaus');
		await page.getByLabel('Betrag (CHF)').fill('7.50');
		await page.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		await expect(page.getByRole('list', { name: 'Spesen, Zuschläge und Notiz' })).toContainText('Parkhaus');

		// Handing in closes the week until it is withdrawn.
		await page.getByRole('button', { name: 'Woche einreichen' }).click();
		await expect(page.getByText('Diese Woche ist eingereicht. Zum Ändern zuerst zurückziehen.')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Zeitblock nachtragen' })).toHaveCount(0);
		await page.getByRole('button', { name: 'Zurückziehen' }).click();
		await expect(page.getByRole('button', { name: 'Zeitblock nachtragen' })).toBeVisible();

		// A sick day counts as planned time.
		await page.getByRole('button', { name: /^Di/ }).first().click();
		await page.getByRole('combobox', { name: 'Tagesart' }).click();
		await page.getByRole('option', { name: 'Krank' }).click();
		await expect(page.getByText(/werden als Krank angerechnet/)).toBeVisible();

		// Approvers see the team's handed-in weeks of last week.
		await page.getByRole('radio', { name: /Team/ }).click();
		await page.getByRole('button', { name: 'Vorherige Woche' }).click();
		const approve = page.getByRole('button', { name: /freigeben$/ }).first();
		const pending = await page.getByRole('button', { name: /freigeben$/ }).count();
		expect(pending).toBeGreaterThan(0);
		await approve.click();
		await expect(page.getByRole('button', { name: /freigeben$/ })).toHaveCount(pending - 1);

		// A person's days open beside the list, and the week can be approved from there.
		const next = (await page
			.getByRole('button', { name: /freigeben$/ })
			.first()
			.getAttribute('aria-label'))!;
		const name = next.replace(/ freigeben$/, '');
		await page.getByRole('button', { name: `Tage von ${name} anzeigen` }).click();
		const sheet = page.getByRole('dialog', { name });
		await expect(sheet.getByRole('heading', { name: 'Tage' })).toBeVisible();
		expect(await sheet.getByRole('listitem').count()).toBeGreaterThanOrEqual(5);
		await sheet.getByRole('button', { name: 'Freigeben' }).click();
		await expect(sheet.getByText('Freigegeben')).toBeVisible();
		await page.keyboard.press('Escape');
		// Measured only once the sheet has slid out: while closing it still sticks out on the right.
		await expect(sheet).toBeHidden();
		await expect(page.getByRole('button', { name: /freigeben$/ })).toHaveCount(pending - 2);

		await page.setViewportSize({ width: 390, height: 844 });
		// The shell switches to the phone layout a render after the resize.
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
			.toBeLessThanOrEqual(0);
		await page.getByRole('radio', { name: 'Meine Zeit' }).click();
		// A full day of last week, with notes on its blocks, still fits the phone.
		await page.getByRole('button', { name: 'Vorherige Woche' }).click();
		await page.getByRole('button', { name: /^Do/ }).first().click();
		await expect(page.getByRole('heading', { name: /^Donnerstag/ })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	},
);

test('shows the year’s accounts and exports a month for payroll', { tag: '@time' }, async ({ page }) => {
	await signIn(page);
	await page.goto('/#/time');
	await page.getByRole('radio', { name: 'Konten' }).click();
	// The demo account: 25 days plus 2 carried over, 5 taken in July, 3 planned between the holidays.
	await expect(page.getByText('19 Tage').first()).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Feiertage' })).toBeVisible();
	await expect(page.getByText('Weihnachten')).toBeVisible();
	await expect(page.getByRole('region', { name: 'Letzte Wochen' })).toBeVisible();

	// An approver sets a colleague's account from the team's week.
	await page.getByRole('radio', { name: /Team/ }).click();
	await page.getByRole('button', { name: 'Vorherige Woche' }).click();
	const name = (await page
		.getByRole('button', { name: /^Tage von / })
		.nth(1)
		.textContent())!.trim();
	await page.getByRole('button', { name: `Tage von ${name} anzeigen` }).click();
	const sheet = page.getByRole('dialog', { name });
	await sheet.getByLabel('Ferienanspruch (Tage)').fill('30');
	const viewport = page.viewportSize()!;
	await page.setViewportSize({ width: 320, height: 844 });
	const hours = sheet.getByLabel('Übertrag Saldo (Stunden)');
	const start = sheet.getByLabel('Saldo zählt ab');
	await expect(start).toBeVisible();
	const offset = (el: HTMLElement) => el.getBoundingClientRect().top;
	expect(Math.abs((await start.evaluate(offset)) - (await hours.evaluate(offset)))).toBeLessThanOrEqual(1);
	await expect(start).toHaveAccessibleDescription(/ab dem ersten Eintrag im Jahr/);
	await page.setViewportSize(viewport);
	await sheet.getByRole('button', { name: 'Konto speichern' }).click();
	await expect(sheet.getByText(/Saldo .* · \d+(\.\d)? Ferientage übrig/)).toContainText('Ferientage übrig');
	await expect(sheet.getByLabel('Ferienanspruch (Tage)')).toHaveValue('30');
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Lohnexport' }).click();
	const exportSheet = page.getByRole('dialog', { name: 'Lohnexport' });
	await expect(exportSheet.getByRole('region', { name: /Vorschau/ })).toBeVisible();
	await exportSheet.getByRole('checkbox', { name: 'Spesen' }).click();
	const download = page.waitForEvent('download');
	await exportSheet.getByRole('button', { name: 'CSV herunterladen' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toMatch(/^Lohnexport-2026-10\.csv$/);
	const text = await readFile((await file.path())!, 'utf8');
	expect(text.split('\r\n')[0]).toBe(
		'﻿Person;Stunden;Saldo;Krank (Tage);Ferien (Tage);Weiterbildung (Tage);Wochenende (Std.)',
	);

	await page.setViewportSize({ width: 390, height: 844 });
	await page.keyboard.press('Escape');
	await page.getByRole('radio', { name: 'Konten' }).click();
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

for (const width of [320, 390, 768]) {
	test('opens the day directly in its week row at ' + width + 'px', { tag: '@time' }, async ({ page }) => {
		await page.setViewportSize({ width, height: 844 });
		await signIn(page);
		await page.goto('/#/time');
		const week = page.getByRole('region', { name: /^KW \d+/ });
		const day = (prefix: RegExp) => week.getByRole('button', { name: prefix }).first();
		const tue = day(/^Di/);
		const wed = day(/^Mi/);
		const type = page.getByRole('combobox', { name: 'Tagesart' });
		await expect(type).toHaveCount(0);
		await tue.click();
		const detail = week.getByRole('region', { name: /^Dienstag/ });
		await expect(detail.getByRole('combobox', { name: 'Tagesart' })).toBeVisible();
		await expect(detail.getByRole('button', { name: 'Zeitblock nachtragen' })).toBeVisible();
		await expect(tue).toHaveAttribute('aria-expanded', 'true');
		expect(await tue.evaluate((el) => el.nextElementSibling?.id === el.getAttribute('aria-controls'))).toBe(true);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
		await type.focus();
		await page.keyboard.press('Escape');
		await expect(detail).toHaveCount(0);
		await expect(tue).toBeFocused();
		await page.keyboard.press('Enter');
		await wed.click();
		await expect(tue).toHaveAttribute('aria-expanded', 'false');
		await expect(wed).toHaveAttribute('aria-expanded', 'true');
		await expect(type).toHaveCount(1);
		await week.getByRole('button', { name: 'Heute', exact: true }).click();
		await expect(day(/^Mo/)).toBeFocused();
		await week.getByRole('button', { name: 'Vorherige Woche' }).click();
		await expect(type).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Einstempeln' })).toBeVisible();
	});
}

test(
	'shows personal time accounts without team approval controls to care workers',
	{ tag: ['@time', '@spitex'] },
	async ({ page }) => {
		await signIn(page, 'daniel.moser@spitex-seeland.ch');
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#/time');
		await expect(page.getByRole('button', { name: 'Einstempeln' })).toBeVisible();
		await page.getByRole('radio', { name: 'Konten' }).click();
		await expect(page.getByRole('heading', { name: 'Feiertage' })).toBeVisible();
		await expect(page.getByRole('radio', { name: /^Team/ })).toHaveCount(0);
		await expect(page.getByRole('button', { name: /Lohnexport|freigeben/ })).toHaveCount(0);
	},
);

test(
	'keeps approved payroll values together and matches the preview to the selected export columns',
	{ tag: '@time' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/time');
		await page.getByRole('radio', { name: /^Team/ }).click();
		await page.getByRole('button', { name: 'Vorherige Woche' }).click();
		await page.getByRole('button', { name: /Alle eingereichten freigeben/ }).click();
		await expect(page.getByRole('button', { name: /freigeben$/ })).toHaveCount(0);
		await page.getByRole('button', { name: 'Lohnexport' }).click();
		const sheet = page.getByRole('dialog', { name: 'Lohnexport' });
		const preview = sheet.getByRole('region', { name: /Vorschau/ });
		await sheet.getByRole('button', { name: 'Nächster Monat' }).click();
		const row = preview.locator('tbody tr').filter({ hasText: 'Sandra Roth' });
		await expect(row).toContainText('+0:43');
		await expect(row.locator('td')).toHaveCount(7);
		const values = await row.locator('td').allInnerTexts();
		for (const width of [390, 320, 720, 740, 768, 1440]) {
			await page.setViewportSize({ width, height: width === 720 ? 450 : 844 });
			await expect.poll(() => preview.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
			await expect.poll(() => preview.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
			await expect(row.locator('td')).toHaveCount(values.length);
			const brokenValues = await row.locator('td').evaluateAll((cells) =>
				cells
					.filter((cell) => {
						const range = document.createRange();
						range.selectNodeContents(cell.lastChild!);
						return range.getClientRects().length > 1;
					})
					.map((cell) => cell.textContent),
			);
			expect(brokenValues, String(width)).toEqual([]);
			for (const [index, value] of values.entries()) await expect(row.locator('td').nth(index)).toContainText(value);
			await preview.locator('tbody tr').last().scrollIntoViewIfNeeded();
			await expect(preview.locator('tbody tr').last()).toBeInViewport();
			await expect(sheet.getByRole('button', { name: 'CSV herunterladen' })).toBeInViewport();
		}
		await page.setViewportSize({ width: 320, height: 844 });
		await expect(row.getByText('Weiterbildung (Tage)')).toBeVisible();
		await expect(row.getByText('Spesen (CHF)')).toBeVisible();
		await sheet.getByRole('checkbox', { name: 'Spesen' }).press('Space');
		await expect(row.getByText('Spesen (CHF)')).toHaveCount(0);
		await expect(row.locator('td')).toHaveCount(6);
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
	},
);

test('approves consecutive weeks once each while the list refreshes slowly', { tag: '@time' }, async ({ page }) => {
	const errors: Error[] = [];
	page.on('pageerror', (error) => errors.push(error));
	await signIn(page);
	await page.evaluate(() =>
		localStorage.setItem(
			'clinks.workspace.network',
			JSON.stringify({ minLatency: 350, maxLatency: 350, failureRate: 0, simulateOffline: false }),
		),
	);
	await page.reload();
	await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
	await page.goto('/#/time');
	await page.getByRole('radio', { name: /^Team/ }).click();
	await page.getByRole('button', { name: 'Vorherige Woche' }).click();
	const approvals = page.getByRole('button', { name: /freigeben$/ });
	await expect(approvals.first()).toBeEnabled();
	const submitted = await approvals.count();
	expect(submitted).toBeGreaterThan(1);
	for (let i = 0; i < submitted; i++) await approvals.first().click();
	await expect(approvals).toHaveCount(0);
	await expect(page.getByRole('button', { name: /Alle eingereichten freigeben/ })).toBeDisabled();
	expect(errors).toEqual([]);
});
