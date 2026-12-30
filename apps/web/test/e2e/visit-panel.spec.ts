import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
import { layoutProblems } from './layout-probe.ts';
import { seriesFixture, suggestionFixture } from './suggestion-fixture.ts';

test.use({ timezoneId: 'Europe/Zurich' });
test.skip(!!process.env.VITE_API_URL, 'Uses a synthetic Spitex team.');
const tag = ['@spitex', '@calendar'];
async function start(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
}
for (const width of [1440, 390]) {
	test(
		'offers free people first, says why others cannot and assigns only on request at ' + width + 'px',
		{ tag: [...tag, '@layout'] },
		async ({ page }, info) => {
			await start(page);
			await page.setViewportSize({ width, height: 844 });
			const { trigger, panel, state, free } = await suggestionFixture(page);
			const original = await state();
			const recommended = panel.getByRole('region', { name: 'Empfohlen' });
			await expect(recommended.getByRole('listitem')).toHaveText([/Besi Morina/, /Fatma Yilmaz.*2:00 \/ 8:00 h/s]);
			const unavailable = panel.getByRole('region', { name: 'Nicht verfügbar' });
			await expect(unavailable.getByRole('listitem')).toHaveCount(3);
			await expect(unavailable).toContainText('Überschneidung mit');
			await expect(unavailable.getByRole('button', { name: /^Zuweisen/ })).toHaveCount(0);
			await expect(panel).toContainText('Fahrzeit und Qualifikation');
			await expect(panel).not.toContainText('Privater Grund');
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await page.screenshot({ path: info.outputPath('assign-' + width + '.png') });
			await page.keyboard.press('Escape');
			await expect(panel).toBeHidden();
			await expect(trigger).toBeFocused();
			expect(await state()).toEqual(original);
			await trigger.click();
			await panel.getByRole('button', { name: 'Zuweisen an Fatma Yilmaz' }).click();
			await expect(panel).toBeHidden();
			await expect(trigger).toHaveCount(0);
			expect(await state()).toEqual({ ...original, assigneeId: free, revision: 2 });
		},
	);
}
test('shows the visit in the plan while a person is pointed at or focused', { tag }, async ({ page }) => {
	await start(page);
	await page.setViewportSize({ width: 1440, height: 900 });
	const { panel, state } = await suggestionFixture(page);
	const original = await state();
	const row = page.getByRole('grid', { name: /Fatma Yilmaz/ });
	const preview = row.locator('[data-tour-preview]');
	await expect(row).toBeVisible();
	await panel.getByRole('listitem').filter({ hasText: 'Fatma Yilmaz' }).hover();
	await expect(preview).toContainText('10:00–11:00');
	await expect(preview).toBeInViewport({ ratio: 1 });
	await expect(page.getByText('+60 Min.', { exact: true })).toBeVisible();
	await panel.getByRole('listitem').filter({ hasText: 'Daniel Moser' }).hover();
	await expect(preview).toHaveCount(0);
	await expect(page.getByRole('grid', { name: /Daniel Moser/ }).locator('[data-tour-preview]')).toContainText(
		'Kein Platz',
	);
	await panel.getByRole('heading', { level: 2 }).hover();
	await expect(page.locator('[data-tour-preview]')).toHaveCount(0);
	await panel.getByRole('button', { name: 'Zuweisen an Fatma Yilmaz' }).focus();
	await expect(preview).toBeVisible();
	// The plan beside the panel stays usable.
	await row.getByRole('button').first().click();
	await expect(panel).toBeVisible();
	expect(await state()).toEqual(original);
});
test(
	'leads to the reserve and to unconfirmed hours, and hides the hours without the right to them',
	{ tag },
	async ({ page }) => {
		await start(page);
		const { panel, state } = await suggestionFixture(page, 'empty');
		const original = await state();
		await expect(panel.getByRole('region', { name: 'Empfohlen' })).toHaveCount(0);
		await expect(panel.getByRole('region', { name: 'Arbeitsfenster ungeklärt' }).getByRole('listitem')).toHaveCount(2);
		await panel.getByRole('button', { name: 'Arbeitsfenster prüfen' }).click();
		const hours = page.getByRole('dialog', { name: /Auslastung der Woche/ });
		await expect(hours).toContainText('Arbeitsfenster ungeklärt');
		// Escape belongs to the sheet once it holds the focus; before that it would close the panel.
		await expect.poll(() => hours.evaluate((node) => node.contains(document.activeElement))).toBe(true);
		await page.keyboard.press('Escape');
		await expect(hours).toBeHidden();
		await panel.getByRole('button', { name: 'Springer-Reserve' }).click();
		const reserve = page.getByRole('dialog', { name: 'Springer-Reserve', exact: true });
		await expect(reserve).toBeVisible();
		await expect(panel).toBeHidden();
		expect(await state()).toEqual(original);
		const restricted = await suggestionFixture(page, 'restricted');
		await expect(restricted.panel.getByRole('button', { name: /^Zuweisen an/ })).not.toHaveCount(0);
		await expect(restricted.panel.getByRole('button', { name: 'Arbeitsfenster prüfen' })).toHaveCount(0);
	},
);
test(
	'respects a booking hold and keeps the chosen start for another try after lost connectivity',
	{ tag },
	async ({ page, context }) => {
		await start(page);
		const { panel, state } = await suggestionFixture(page, 'hold');
		const original = await state();
		await expect(panel.getByRole('region', { name: 'Empfohlen' }).getByRole('listitem')).toHaveText([/Fatma Yilmaz/]);
		await panel.getByLabel('Einsatzbeginn').fill('12:30');
		const assign = panel.getByRole('button', { name: 'Zuweisen an Besi Morina' });
		await expect(assign).toBeVisible();
		await context.setOffline(true);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
		await assign.click();
		await expect(panel.getByRole('alert').first()).toContainText('Keine Verbindung');
		expect(await state()).toEqual(original);
		await context.setOffline(false);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
		await expect(panel.getByLabel('Einsatzbeginn')).toHaveValue('12:30');
		const retry = panel.getByRole('button', { name: 'Erneut laden' });
		if (await retry.isVisible()) await retry.click();
		await assign.click();
		await expect(panel).toBeHidden();
		expect(await state()).toMatchObject({ start: '2026-11-23T11:30:00.000Z', revision: 2 });
	},
);
test(
	'repeats an assignment on several weekdays, leaves out a day and keeps days without a free person open',
	{ tag: [...tag, '@layout'] },
	async ({ page }, info) => {
		await start(page);
		await page.setViewportSize({ width: 1440, height: 1000 });
		const assignees = await seriesFixture(page);
		const card = page.locator('[data-client-visits]').filter({ hasText: 'Morgenpflege' });
		await card.getByRole('button', { name: /^Zuweisung für .* wiederholen$/ }).click();
		const panel = page.locator('[data-visit-panel]');
		const form = panel.getByRole('form', { name: 'Zuweisung wiederholen' });
		await form.getByRole('combobox').click();
		// Nobody confirmed Daniel's hours: saving would leave these visits open, so nothing is promised.
		await page.getByRole('option', { name: /Daniel/ }).click();
		await expect(form.getByRole('button', { name: /^Dienstag, 6\. Januar .*Arbeitsfenster ungeklärt/ })).toBeVisible();
		await expect(form.getByRole('button', { name: '0 Einsätze zuweisen' })).toBeDisabled();
		await expect(page.getByRole('option')).toHaveCount(0);
		await page.screenshot({ path: info.outputPath('series-unclear-1440.png') });
		await form.getByRole('combobox').click();
		await page.getByRole('option', { name: /Fatma/ }).click();
		const days = form.getByRole('group', { name: 'Wochentage' });
		await expect(days.getByRole('button', { name: 'Di', exact: true })).toHaveAttribute('aria-pressed', 'true');
		await expect(form.getByRole('status')).toContainText('3 von 3 ausgewählt');
		await days.getByRole('button', { name: 'Do', exact: true }).click();
		await expect(form.getByRole('status')).toContainText('6 von 6 ausgewählt · 1 Einsatz weiterhin offen');
		// Fatma is busy on Thursday the 8th.
		await expect(form.getByRole('button', { name: /^Donnerstag, 8\. Januar .*nicht frei/ })).toBeVisible();
		const skipped = form.getByRole('button', { name: /^Dienstag, 13\. Januar/ });
		await skipped.click();
		await expect(skipped).toHaveAttribute('aria-pressed', 'false');
		await page.mouse.move(0, 0);
		await skipped.blur();
		await expect(form.getByRole('status')).toContainText('5 von 6 ausgewählt');
		await expect.poll(() => layoutProblems(page)).toEqual([]);
		await page.screenshot({ path: info.outputPath('series-1440.png') });
		await form.getByRole('button', { name: '4 Einsätze zuweisen' }).click();
		await expect(panel).toBeHidden();
		await expect(page.getByText(/^Planungskonflikt/)).toBeVisible();
		expect(await assignees()).toEqual({
			'2032-01-06': 'Fatma',
			'2032-01-08': null,
			'2032-01-13': null,
			'2032-01-15': 'Fatma',
			'2032-01-20': 'Fatma',
			'2032-01-22': 'Fatma',
		});
	},
);

test.describe('while working in a different time zone', () => {
	test.use({ timezoneId: 'Europe/London' });
	test('plans in office time and names the zone', { tag }, async ({ page }) => {
		await start(page);
		const { panel, state } = await suggestionFixture(page);
		await expect(panel.getByLabel('Einsatzbeginn')).toHaveValue('10:00');
		await expect(panel).toContainText('Europe/Zurich');
		await panel.getByRole('button', { name: 'Zuweisen an Fatma Yilmaz' }).click();
		await expect(panel).toBeHidden();
		expect(await state()).toMatchObject({ start: '2026-11-23T09:00:00.000Z', revision: 2 });
	});
});
