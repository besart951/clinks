import { test, expect, type Page } from '@playwright/test';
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
test(
	'edits a weekly treatment from the patient card and assigns just the matching visit',
	{ tag: '@spitex' },
	async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 1370 });
		await tour(page);
		const edit = page.getByRole('button', { name: /Behandlungsplan von/ }).first();
		await edit.click();
		const dialog = page.getByRole('dialog');
		await dialog.getByText('Einsatz hinzufügen').click();
		const fields = dialog.getByRole('article').last();
		await fields.getByLabel('Tätigkeit').fill('Abendpflege neu');
		await fields.getByLabel('Beginn').fill('17:30');
		await fields.getByRole('button', { name: 'So', exact: true }).click();
		await fields.getByRole('switch').click();
		await fields.getByLabel('Ankunft frühestens').fill('17:00');
		await fields.getByLabel('Ankunft spätestens').fill('18:00');
		await dialog.getByText('Änderungen prüfen').click();
		await expect(dialog.locator('dl')).toContainText('Neue Einsätze 8');
		await dialog.getByText('Änderungen speichern').click();
		const card = page.getByRole('listitem').filter({ hasText: 'Abendpflege neu' }).first();
		await expect(card).toHaveAttribute('draggable', 'true');
		await expect(card.locator('[draggable=true]')).toHaveCount(2);
		await card.getByRole('button', { name: /Behandlungsplan von/ }).click();
		const series = dialog.getByRole('article').last();
		await expect(series.getByLabel('Tätigkeit')).toHaveValue('Abendpflege neu');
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
		await card.getByText('Abendpflege neu', { exact: true }).hover();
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
		const targetPosition = { x: 30, y: Math.round(box.height * 0.85) };
		await card.getByRole('button', { name: /Behandlungsplan von/ }).dragTo(row, { targetPosition });
		await expect(row.getByRole('button', { name: /Abendpflege neu/ })).toHaveCount(0);
		await card.getByText('Simon Lüthi', { exact: true }).dragTo(row, { targetPosition });
		await expect(row.getByRole('button', { name: /Abendpflege neu/ })).toHaveCount(1);
		await expect(card).toHaveCount(0);
		await expect(edit).toBeVisible();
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
	'keeps a mobile visit open on absence and requests confirmation outside the window',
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
		await page.getByRole('button', { name: /Behandlungsplan von/ }).click();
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
		await expect(dialog.getByText(/Im Ankunftsfenster/)).toBeVisible();
		await expect(dialog.getByRole('status')).toContainText('09:45–10:45');
		expect((await fixture.state()).assigneeId).toBeNull();
		await dialog.getByText('Ausserhalb zuweisen').click();
		await expect.poll(async () => (await fixture.state()).assigneeId).not.toBeNull();
		expect(await fixture.state()).toMatchObject({
			start: '2026-11-23T08:45:00.000Z',
			end: '2026-11-23T09:45:00.000Z',
			revision: 3,
		});
	},
);
