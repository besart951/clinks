import { test, expect, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { layoutProblems } from './layout-probe.ts';
import { signIn } from './helpers.ts';
import { suggestionFixture } from './suggestion-fixture.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the seeded Spitex workspace.');
test.use({ timezoneId: 'Europe/Zurich' });
async function tour(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await page.goto('/#/spitex');
	await expect(page.getByRole('button', { name: /Behandlungsplan von/ }).first()).toBeVisible();
}

// An assignment toast is also a list item containing the activity. Identify the patient independently of the visit.
function treatmentCard(page: Page, patient: string) {
	const edit = page.getByRole('button', { name: `Behandlungsplan von ${patient} bearbeiten`, exact: true });
	return { edit, card: page.getByRole('listitem').filter({ has: edit }) };
}

test(
	'edits a weekly treatment from the patient card and assigns just the matching visit',
	{ tag: '@spitex' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 1370 });
		await tour(page);
		const { edit, card } = treatmentCard(page, 'Simon Lüthi');
		await edit.click();
		const dialog = page.getByRole('dialog');
		await dialog.getByText('Einsatz hinzufügen').click();
		const fields = dialog.getByRole('article').last();
		await fields.getByLabel('Tätigkeit').fill('Abendpflege neu');
		await fields.getByLabel('Enddatum (optional)').fill('2026-12-20');
		await fields.getByLabel('Wunschbeginn').fill('17:30');
		await fields.getByRole('button', { name: 'So', exact: true }).click();
		await fields.getByRole('switch').click();
		await fields.getByLabel('Ankunft frühestens').fill('17:00');
		await fields.getByLabel('Ankunft spätestens').fill('18:00');
		await dialog.getByText('Änderungen prüfen').click();
		await expect(dialog.locator('dl')).toContainText('Neue Einsätze 8');
		await dialog.getByText('Änderungen speichern').click();
		const evening = card.getByText('Abendpflege neu', { exact: true });
		await expect(evening).toBeVisible();
		await expect(card).toHaveAttribute('draggable', 'true');
		await expect(card.locator('[draggable=true]')).toHaveCount(2);
		await edit.click();
		const series = dialog.getByRole('article').last();
		await expect(series.getByLabel('Tätigkeit')).toHaveValue('Abendpflege neu');
		await series.getByRole('button', { name: 'Ab diesem Datum' }).click();
		await series.getByLabel('Dauer in Minuten').fill('40');
		await dialog.getByText('Änderungen prüfen').click();
		await expect(dialog.locator('dl')).toContainText('Geänderte Einsätze 8');
		await dialog.getByText('Änderungen speichern').click();
		await expect(card).toContainText('40 Min.');
		await page.getByRole('button', { name: 'Zeit von oben nach unten' }).click();
		const row = page.getByRole('grid', { name: /Daniel Moser/ });
		await expect.poll(async () => (await row.boundingBox())?.height ?? 0).toBeGreaterThan(500);
		const box = (await row.boundingBox())!;

		const preview = row.locator('[data-tour-preview]');
		// A specific activity stays selected even when the pointer is near the morning visit.
		await evening.hover();
		await page.mouse.down();
		await page.mouse.move(box.x + 30, box.y + box.height * 0.22, { steps: 12 });
		// Entering the column fires dragenter. Move within it to fire dragover as well.
		await page.mouse.move(box.x + 32, box.y + box.height * 0.22);
		await expect(preview).toContainText('Abendpflege neu');
		await page.keyboard.press('Escape');
		await page.mouse.up();
		await expect(preview).toHaveCount(0);
		await expect(card.getByRole('button', { name: /zuweisen an$/ })).toHaveCount(2);

		// Dragging the name picks the closest visit. Dragging a button must never assign anything.
		const targetPosition = { x: 30, y: Math.round(box.height * (16 / 24)) };
		await edit.dragTo(row, { targetPosition });
		await expect(row.getByRole('button', { name: /Abendpflege neu/ })).toHaveCount(0);
		await card.getByText('Simon Lüthi', { exact: true }).dragTo(row, { targetPosition });
		await expect(row.getByRole('button', { name: /Abendpflege neu/ })).toHaveCount(1);
		await expect(evening).toHaveCount(0);
		await expect(card.getByRole('button', { name: /Morgenpflege.*zuweisen an$/ })).toBeVisible();
		await edit.click();
		await expect(dialog.getByText('Wunschzeit 17:30–18:10')).toBeVisible();
		const protectedSeries = dialog.getByRole('article').last();
		await protectedSeries.getByRole('button', { name: 'Entfernen', exact: true }).click();
		await dialog.getByText('Änderungen prüfen').click();
		await dialog.getByText(/Diese Einsätze bleiben bestehen/).click();
		await expect(dialog.locator('details')).toContainText('Daniel Moser');
		await expect(dialog.locator('details')).toContainText('Abendpflege neu');
		await dialog.getByText('Weiter bearbeiten').click();
		await protectedSeries.getByRole('button', { name: 'Rückgängig' }).click();
		await dialog.getByRole('button', { name: 'Abbrechen' }).click();
		const assigned = row.getByRole('button', { name: /Abendpflege neu/ });
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		await assigned.dragTo(open, { targetPosition: { x: 20, y: 200 } });
		await expect(evening).toBeVisible();
		await expect(card).toContainText('17:30');
		await expect(card).toContainText('40 Min.');
	},
);

test('assigns a block directly from the open visits column', { tag: '@spitex' }, async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 1370 });
	await tour(page);
	await page.getByRole('button', { name: 'Zeit von oben nach unten' }).click();
	const open = page.getByRole('grid', { name: /Offene Einsätze/ });
	const person = page.getByRole('grid', { name: /Besi Morina/ });
	await expect.poll(async () => (await person.boundingBox())?.height ?? 0).toBeGreaterThan(500);
	const visit = open.getByRole('button', { name: /Simon Lüthi/ });
	const id = await visit.getAttribute('data-entry-id');
	await visit.dragTo(person, { targetPosition: { x: 30, y: 200 } });
	await expect(visit).toHaveCount(0);
	await expect(person.getByRole('button', { name: /Simon Lüthi/ })).toHaveAttribute('data-entry-id', id!);
});

test(
	'keeps a mobile visit open on absence or collision and accepts a free time outside the window',
	{ tag: '@spitex' },
	async ({ page }) => {
		await tour(page);
		// Let the assignment sheet open while the plan is still reloading after the edit.
		await page.evaluate(() =>
			localStorage.setItem(
				'clinks.workspace.network',
				JSON.stringify({ minLatency: 500, maxLatency: 500, failureRate: 0, simulateOffline: false }),
			),
		);
		const fixture = await suggestionFixture(page);
		await page.keyboard.press('Escape');
		await page.setViewportSize({ width: 390, height: 844 });
		await expect(
			page.locator('li[draggable=true]').filter({ has: page.getByRole('button', { name: /zuweisen an$/ }) }),
		).toHaveCount(0);
		await page
			.locator('[data-client-visits]')
			.filter({ has: page.getByRole('button', { name: /zuweisen an$/ }) })
			.getByRole('button', { name: /Behandlungsplan von/ })
			.click();
		const dialog = page.getByRole('dialog');
		await dialog.getByRole('switch').click();
		await dialog.getByLabel('Ankunft frühestens').fill('10:00');
		await dialog.getByLabel('Ankunft spätestens').fill('10:05');
		await dialog.getByText('Änderungen prüfen').click();
		await dialog.getByText('Änderungen speichern').click();
		await page.getByRole('button', { name: /zuweisen an$/ }).click();
		await dialog.getByRole('combobox').click();
		await page.getByRole('option', { name: /Ruth/ }).click();
		await expect(dialog.getByText('Kein Platz')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Zuweisen', exact: true })).toBeDisabled();
		await expect(dialog).toContainText('Ankunft 10:00–10:05');
		await dialog.getByRole('combobox').click();
		await page.getByRole('option', { name: /Daniel/ }).click();
		await expect(dialog.getByText('Kein Platz')).toBeVisible();
		await dialog.getByLabel('Einsatzbeginn').fill('09:45');
		await expect(dialog.getByRole('status')).toContainText('09:45–10:45');
		expect((await fixture.state()).assigneeId).toBeNull();
		await dialog.getByRole('button', { name: 'Zuweisen', exact: true }).click();
		await expect.poll(async () => (await fixture.state()).assigneeId).not.toBeNull();
		expect(await fixture.state()).toMatchObject({
			start: '2026-11-23T08:45:00.000Z',
			end: '2026-11-23T09:45:00.000Z',
			revision: 3,
		});
	},
);

test(
	'plans a duration-only series from the weekly card and edits one occurrence without affecting tomorrow',
	{ tag: '@spitex' },
	async ({ page }) => {
		await tour(page);
		const { edit, card } = treatmentCard(page, 'Simon Lüthi');
		await edit.click();
		const sheet = page.getByRole('dialog');
		const apply = async () => {
			await sheet.getByText('Änderungen prüfen').click();
			await sheet.getByText('Änderungen speichern').click();
			await expect(sheet).toBeHidden();
		};
		await sheet.getByText('Einsatz hinzufügen').click();
		const treatment = sheet.getByRole('article').last();
		await treatment.getByLabel('Tätigkeit').fill('Pflege ohne Beginn');
		await treatment.getByLabel('Dauer in Minuten').fill('120');
		await treatment.getByRole('button', { name: 'Di', exact: true }).click();
		await apply();
		await expect(card.getByText('Pflege ohne Beginn', { exact: true })).toBeVisible();
		await expect(card).toContainText('Ohne Wunschzeit');
		const total = page.getByRole('status', { name: 'Tagessumme der angezeigten Einsätze' });
		await expect(total).toHaveText('16 Einsätze · 14:15 h geplant · davon 3 offen');
		await edit.click();
		await expect(treatment.getByLabel('Wunschbeginn')).toHaveValue('');
		await expect(treatment.getByRole('button', { name: 'Nur dieser Einsatz' })).toHaveAttribute('aria-pressed', 'true');
		await treatment.getByLabel('Dauer in Minuten').fill('45');
		await apply();
		await expect(card.getByRole('group').filter({ hasText: 'Pflege ohne Beginn' })).toContainText('45 Min.');
		await expect(total).toHaveText('16 Einsätze · 13:00 h geplant · davon 3 offen');
		await edit.click();
		await sheet.getByRole('button', { name: /Dienstag/ }).click();
		await expect(treatment.getByLabel('Dauer in Minuten')).toHaveValue('120');
		await expect(treatment.getByLabel('Wunschbeginn')).toHaveValue('');
		await treatment.getByRole('button', { name: 'Nur diese Woche' }).click();
		await treatment.getByLabel('Wunschbeginn').fill('22:00');
		await treatment.getByLabel('Wunschende').fill('22:30');
		await expect(treatment.getByLabel('Dauer in Minuten')).toHaveValue('30');
		await sheet.getByText('Änderungen prüfen').click();
		await expect(sheet.locator('dl')).toContainText('Geänderte Einsätze 1');
		await sheet.getByText('Änderungen speichern').click();
		await expect(sheet).toBeHidden();
		await edit.click();
		await sheet.getByRole('button', { name: /Dienstag/ }).click();
		await expect(treatment.getByLabel('Wunschbeginn')).toHaveValue('22:00');
		await expect(treatment.getByLabel('Wunschende')).toHaveValue('22:30');
	},
);

test.describe('touch planning', () => {
	test.use({ hasTouch: true });
	test(
		'keeps long staff names clear of the assignment time in portrait and landscape',
		{ tag: ['@spitex', '@layout'] },
		async ({ page }) => {
			await tour(page);
			const surname = 'Musterfrauen-Rothenbühler von Niederhasli';
			await page.evaluate((name) => {
				const key = 'clinks.workspace.database.v2';
				const data: Snapshot = JSON.parse(localStorage.getItem(key)!);
				data.users.find((user) => user.firstName === 'Besi')!.lastName = name;
				localStorage.setItem(key, JSON.stringify(data));
			}, surname);
			await page.goto('about:blank');
			await page.setViewportSize({ width: 320, height: 640 });
			await page.goto('/#/spitex?date=2026-11-24');
			const card = page.locator('[data-client-visits]').filter({ hasText: 'Margrit Fischer' });
			await card.getByRole('button', { name: /zuweisen an$/ }).tap();
			const dialog = page.getByRole('dialog', { name: 'Zuweisen' });
			const person = dialog.getByRole('combobox');
			const time = dialog.getByLabel('Einsatzbeginn');
			await person.tap();
			const option = page.getByRole('option', { name: 'Besi ' + surname });
			await expect(option).toBeInViewport({ ratio: 1 });
			await option.tap();
			await expect(person).toContainText(surname);
			for (const viewport of [
				{ width: 320, height: 640 },
				{ width: 844, height: 390 },
			]) {
				await page.setViewportSize(viewport);
				await expect
					.poll(async () => {
						const field = (await person.boundingBox())!;
						const input = (await time.boundingBox())!;
						const panel = (await dialog.boundingBox())!;
						const right = field.x + field.width;
						return right <= panel.x + panel.width && (right <= input.x || field.y + field.height <= input.y);
					})
					.toBe(true);
				await expect
					.poll(() =>
						person.evaluate((button) =>
							[button, button.querySelector('span')!].every(
								(el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1,
							),
						),
					)
					.toBe(true);
				await expect(dialog.getByRole('button', { name: 'Zuweisen', exact: true })).toBeInViewport({ ratio: 1 });
			}
			await time.fill('10:25');
			await expect(dialog.getByRole('status')).toContainText('10:25–11:10');
		},
	);
	test(
		'keeps the selected employee and time for a retry after lost connectivity',
		{ tag: ['@spitex', '@calendar'] },
		async ({ page, context }) => {
			await tour(page);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.goto('/#/spitex?date=2026-11-24');
			const card = page.locator('[data-client-visits]').filter({ hasText: 'Margrit Fischer' });
			await card.getByRole('button', { name: /zuweisen an$/ }).tap();
			const assignment = page.getByRole('dialog', { name: 'Zuweisen' });
			await expect(assignment).toContainText('45 Min.');
			await assignment.getByRole('combobox').tap();
			await page.getByRole('option', { name: 'Besi Morina' }).tap();
			const time = assignment.getByLabel('Einsatzbeginn');
			await time.fill('10:25');
			const submit = assignment.getByRole('button', { name: 'Zuweisen', exact: true });
			await expect(assignment.getByRole('status')).toContainText('10:25–11:10 · ausserhalb');
			await context.setOffline(true);
			await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
			await submit.tap();
			await expect(assignment.getByRole('alert')).toContainText('Keine Verbindung');
			await expect(assignment.getByRole('combobox')).toContainText('Besi Morina');
			await expect(time).toHaveValue('10:25');
			await context.setOffline(false);
			await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
			await submit.tap();
			await expect(assignment).toBeHidden();
			await expect(card).toContainText('10:25 · Besi Morina');
			await expect(card.getByRole('button', { name: /zuweisen an$/ })).toHaveCount(0);
		},
	);
	test(
		'keeps a draft on a narrow phone and opens the selected flexible visit above its week',
		{ tag: ['@spitex', '@layout'] },
		async ({ page }) => {
			await tour(page);
			await page.setViewportSize({ width: 320, height: 650 });
			await page.goto('/#/spitex?date=2026-11-24');
			await page.getByRole('button', { name: /Behandlungsplan von Margrit Fischer/ }).tap();
			const plan = page.getByRole('dialog', { name: /Behandlungsplan/ });
			await plan.getByRole('button', { name: 'Einsatz hinzufügen' }).tap();
			const activity = plan.getByRole('article').last();
			await expect(plan.getByRole('alert')).toHaveCount(0);
			const title = activity.getByLabel('Tätigkeit');
			await title.fill('Begleitung morgens');
			await activity.getByLabel('Dauer in Minuten').fill('90');
			const dates = await activity
				.locator('input[type="date"]')
				.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
			expect(dates[1]).toBeGreaterThan(dates[0]!);
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			const confirm = page.getByRole('dialog', { name: 'Änderungen verwerfen?' });
			for (const dismiss of [
				() => page.keyboard.press('Escape'),
				() => plan.getByRole('button', { name: 'Abbrechen' }).tap(),
				() => plan.getByRole('button', { name: 'Schliessen' }).tap(),
			]) {
				await dismiss();
				await confirm.getByRole('button', { name: 'Abbrechen' }).tap();
				await expect(title).toHaveValue('Begleitung morgens');
			}
			const save = async () => {
				await plan.getByRole('button', { name: 'Änderungen prüfen' }).tap();
				await plan.getByRole('button', { name: 'Änderungen speichern' }).tap();
				await expect(plan).toBeHidden();
			};
			await save();
			await page.getByRole('button', { name: /Wochenplan von Margrit Fischer/ }).tap();
			const week = page.getByRole('dialog', { name: /Wochenplan/ });
			const row = week.getByRole('button', { name: /Begleitung morgens/ }).first();
			await row.tap();
			await week.getByRole('button', { name: 'Behandlungsplan', exact: true }).tap();
			await expect(title).toBeFocused();
			await expect(title).toHaveValue('Begleitung morgens');
			await expect(activity.getByLabel('Wunschbeginn')).toHaveValue('');
			await activity.getByLabel('Dauer in Minuten').fill('50');
			await save();
			await expect(row).toContainText('Ohne Wunschzeit · 50 Min.');
			await expect(week.getByRole('button', { name: /08:00–08:45.*Morgenpflege/ }).first()).toBeVisible();
		},
	);
});

test(
	'returns a visit to its preferred start or restores its assignment if the move fails',
	{ tag: ['@spitex', '@calendar'] },
	async ({ page, context }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await tour(page);
		await page.goto('/#/spitex?date=2026-11-24');
		const person = page.getByRole('grid', { name: /Fatma Yilmaz/ });
		const open = page.getByRole('grid', { name: /Offene Einsätze/ });
		const assigned = person.getByRole('button', { name: /Verena Baumann/ });
		const start = await assigned.getAttribute('aria-label');
		await context.setOffline(true);
		await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
		await expect(page.getByText(/Keine Verbindung.*Änderungen können/).first()).toBeVisible();
		await assigned.hover();
		const row = (await open.boundingBox())!;
		await page.mouse.down();
		await page.mouse.move(row.x + row.width * 0.45, row.y + 30, { steps: 15 });
		await page.mouse.move(row.x + row.width * 0.45 + 2, row.y + 30);
		const feedback = open.locator('[data-tour-preview]');
		await expect(feedback).toContainText('Offene Einsätze');
		await expect(feedback).toContainText('08:00–08:30');
		await page.mouse.up();
		await expect(page.getByText(/Keine Verbindung.*Änderung wurde/).first()).toBeVisible();
		await expect(assigned).toHaveAttribute('aria-label', start!);
		await expect(assigned).toHaveAttribute('draggable', 'true');
		await expect(page.locator('[data-open-count]')).toHaveText('4');
		await context.setOffline(false);
	},
);

test(
	'places separate visits in quick succession and keeps both cards within reach on a smaller screen',
	{ tag: ['@spitex', '@layout'] },
	async ({ page }) => {
		await tour(page);
		await page.evaluate(() =>
			localStorage.setItem(
				'clinks.workspace.network',
				JSON.stringify({ minLatency: 800, maxLatency: 800, failureRate: 0, simulateOffline: false }),
			),
		);
		await page.goto('about:blank');
		await page.setViewportSize({ width: 1024, height: 768 });
		await page.goto('/#/spitex?date=2026-11-24');
		const row = page.getByRole('grid', { name: /Besi Morina/ });
		await expect(row).toBeVisible({ timeout: 15000 });
		await expect(page.getByRole('link', { name: 'Besi Morina', exact: true }).first()).toBeVisible();
		const margrit = page.locator('[data-client-visits]').filter({ hasText: 'Margrit Fischer' });
		const verena = page.locator('[data-client-visits]').filter({ hasText: 'Verena Baumann' });
		const source = margrit.getByText('Margrit Fischer', { exact: true });
		await expect(source).toBeInViewport();
		await expect(row).toBeInViewport();
		await expect.poll(() => layoutProblems(page)).toEqual([]);
		const box = (await row.boundingBox())!;
		const at = (fraction: number) => ({ targetPosition: { x: Math.round(box.width * fraction), y: 30 } });
		await source.dragTo(row, at(0.34));
		await expect(margrit).toHaveAttribute('draggable', 'false');
		await verena.getByText('Verena Baumann', { exact: true }).dragTo(row, at(0.39));
		await expect(row.getByRole('button', { name: /Margrit Fischer/ })).toBeVisible();
		await expect(row.getByRole('button', { name: /Verena Baumann/ })).toBeVisible();
		await expect(page.locator('[data-open-count]')).toHaveText('2');
	},
);

test(
	'keeps the preview and saved time aligned when the grid scrolls under a stationary pointer',
	{ tag: ['@spitex', '@calendar'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await tour(page);
		await page.goto('/#/spitex?date=2026-11-24');
		const client = page.locator('[data-client-visits]').getByText('Margrit Fischer', { exact: true });
		const person = page.getByRole('grid', { name: /Besi Morina/ });
		await client.hover();
		const row = (await person.boundingBox())!;
		const x = Math.round(row.x + row.width * 0.45);
		await page.mouse.down();
		await page.mouse.move(x - 2, row.y + 30, { steps: 12 });
		await page.mouse.move(x, row.y + 30);
		const marker = person.locator('[data-drop-preview]');
		const preview = person.locator('[data-tour-preview]');
		await expect(marker).toBeVisible();
		const initial = await marker.innerText();
		// Advance the real scroll container without dispatching a second dragover.
		await person.evaluate((el) => {
			el.closest<HTMLElement>('[data-zoom]')!.scrollLeft += 144;
		});
		await expect(marker).not.toHaveText(initial);
		// The first scroll hits a busy slot. Continuing past it must restore a valid proposal.
		await expect(preview).toContainText('Kein Platz');
		await person.evaluate((el) => {
			el.closest<HTMLElement>('[data-zoom]')!.scrollLeft += 96;
		});
		await expect(preview).not.toContainText('Kein Platz');
		await expect.poll(async () => Math.abs((await marker.boundingBox())!.x - x)).toBeLessThan(5);
		const time = (await marker.innerText()).trim();
		await expect(preview).toContainText(time);
		await page.mouse.up();
		await expect(person.getByRole('button', { name: /Margrit Fischer/ })).toHaveAttribute(
			'aria-label',
			new RegExp('^' + time + '–'),
		);
	},
);

test(
	'keeps the full overnight interval visible without extending the time axis',
	{ tag: ['@spitex', '@calendar', '@layout'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await tour(page);
		await page.goto('/#/spitex?date=2026-11-24');
		const person = page.getByRole('grid', { name: /Besi Morina/ });
		const client = page.locator('[data-client-visits]').getByText('Margrit Fischer', { exact: true });
		await client.hover();
		const right = await person.evaluate((el) => {
			const frame = el.closest<HTMLElement>('[data-zoom]')!;
			frame.scrollLeft = frame.scrollWidth;
			return el.getBoundingClientRect().right;
		});
		const row = (await person.boundingBox())!;
		await page.mouse.down();
		await page.mouse.move(right - 14, row.y + 29, { steps: 14 });
		await page.mouse.move(right - 12, row.y + 30);
		const bubble = person.locator('[data-tour-preview]');
		await expect(bubble).toContainText('23:50–00:35');
		await expect(bubble).toBeInViewport({ ratio: 1 });
		await expect.poll(() => layoutProblems(page)).toEqual([]);
		expect(
			await person.evaluate((el) => {
				const frame = el.closest<HTMLElement>('[data-zoom]')!;
				return frame.scrollWidth - frame.scrollLeft - frame.clientWidth;
			}),
		).toBe(0);
		await page.mouse.up();
		await expect(person.getByRole('button', { name: /23:50–00:35 Margrit Fischer/ })).toBeVisible();
	},
);

test(
	'saves multiple weekly treatments together, extends them and stops one weekday',
	{ tag: ['@spitex', '@calendar'] },
	async ({ page }) => {
		await tour(page);
		const edit = page.getByRole('button', { name: /Behandlungsplan von Simon Lüthi/ });
		const sheet = page.getByRole('dialog', { name: /Behandlungsplan/ });
		await edit.click();
		const add = sheet.getByRole('button', { name: 'Einsatz hinzufügen' });
		await add.click();
		const last = sheet.getByRole('article').last();
		await last.getByLabel('Tätigkeit').fill('Abendrunde');
		await last.getByLabel('Wunschbeginn').fill('21:00');
		await last.getByRole('button', { name: 'Di', exact: true }).click();
		await sheet.getByRole('button', { name: /Dienstag/ }).click();
		await expect(sheet.getByLabel('Tätigkeit').first()).toHaveValue('Abendrunde');
		await add.click();
		await sheet.getByLabel('Tätigkeit').and(page.locator('input:focus')).fill('Zusatzbesuch');
		await sheet.getByRole('button', { name: /Montag/ }).click();
		await expect(last.getByLabel('Tätigkeit')).toHaveValue('Abendrunde');
		const preview = sheet.getByText('Änderungen prüfen', { exact: true });
		const save = sheet.getByText('Änderungen speichern', { exact: true });
		await preview.click();
		await expect(sheet.locator('dl')).toContainText('Neue Einsätze 42');
		await expect(sheet.getByText(/bis auf Widerruf/)).toHaveCount(2);
		await save.click();
		await expect(sheet).toBeHidden();
		await page.goto('/#/spitex?date=2027-03-01');
		const card = page.locator('[data-client-visits]').filter({ hasText: 'Simon Lüthi' });
		await expect(card).toContainText('Abendrunde');
		await edit.click();
		const series = sheet.getByRole('article').first();
		await series.getByRole('button', { name: 'Entfernen', exact: true }).click();
		await expect(series.getByRole('button', { name: 'Diesen Wochentag ab Datum' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await preview.click();
		await expect(sheet.locator('dl')).toContainText('Entfernte Einsätze 1');
		await save.click();
		await expect(sheet).toBeHidden();
		await expect(card).toHaveCount(0);
		await page.goto('/#/spitex?date=2027-03-09');
		await expect(card).toContainText('Abendrunde');
		await expect(card).toContainText('Zusatzbesuch');
	},
);

test.describe('Past visits', () => {
	test.use({ hasTouch: true });
	test(
		'offers the next matching weekday from a protected past visit on touch',
		{ tag: ['@spitex', '@layout'] },
		async ({ page }) => {
			await tour(page);
			await page.setViewportSize({ width: 390, height: 844 });
			await page.clock.setFixedTime(new Date('2026-11-24T09:00:00Z'));
			await page.getByRole('button', { name: /Behandlungsplan von Simon Lüthi/ }).tap();
			const plan = page.getByRole('dialog', { name: /Behandlungsplan/ });
			await expect(plan.getByText(/Dieser Tag ist vorbei/)).toContainText('30.11.2026');
			await expect(plan.getByText(/Geschützt/).first()).toBeVisible();
			await plan.getByRole('button', { name: 'Einsatz hinzufügen' }).tap();
			const fields = plan.getByRole('article').last();
			await expect(fields.getByLabel('Planen ab')).toHaveValue('2026-11-30');
			await fields.getByLabel('Tätigkeit').fill('Zusätzliche Pflege');
			await expect.poll(() => layoutProblems(page)).toEqual([]);
			await plan.getByRole('button', { name: 'Änderungen prüfen' }).tap();
			await expect(plan.locator('dl')).toContainText('Neue Einsätze 14');
			await plan.getByRole('button', { name: 'Änderungen speichern' }).tap();
			await expect(plan).toBeHidden();
			await page.goto('/#/spitex?date=2026-11-30');
			await expect(page.locator('[data-client-visits]').filter({ hasText: 'Simon Lüthi' })).toContainText(
				'Zusätzliche Pflege',
			);
		},
	);
});
