import { expect, test } from '@playwright/test';
import { signIn } from './helpers';
test.skip(!!process.env.VITE_API_URL, 'Uses the populated workspace in the browser demo.');
test(
	'restores a draft on a narrow phone and warns before omitting its attachment',
	{ tag: ['@mail', '@documents'] },
	async ({ page }) => {
		await signIn(page);
		await page.setViewportSize({ width: 320, height: 672 });
		await page.goto('/#/mail');
		await page.getByRole('button', { name: 'Neue Mail' }).click();
		const sheet = page.getByRole('dialog', { name: 'Neue Mail' });
		const email = 'terminplanung-bern-long-contact@example.org';
		const subject = 'Dokumente für den nächsten Termin';
		const to = sheet.getByLabel('An', { exact: true });
		await to.fill(email);
		await to.press('Enter');
		await sheet.getByLabel('Betreff').fill(subject);
		await sheet.locator('#m-body').fill('Bis Dienstag');
		await sheet.getByRole('combobox', { name: 'Dokument anhängen' }).click();
		const file = page.getByRole('option').first();
		const attachment = await file.innerText();
		await file.click();
		await expect(sheet.getByRole('button', { name: attachment + ' entfernen' })).toBeVisible();
		const save = sheet.getByRole('button', { name: 'Als Entwurf speichern' });
		const send = sheet.getByRole('button', { name: 'Senden', exact: true });
		await expect(send).toBeInViewport();
		expect((await send.boundingBox())?.y).toEqual((await save.boundingBox())?.y);
		await save.click();
		const warning = page.getByRole('dialog', { name: 'Entwurf speichern?' });
		await expect(warning.getByText(/Anhänge werden/)).toBeVisible();
		await warning.getByRole('button', { name: 'Als Entwurf speichern' }).click();
		await expect(sheet).toBeHidden();
		await page.reload();
		await page.getByRole('button', { name: /^Entwürfe/ }).click();
		await page.getByText(subject, { exact: true }).first().click();
		await expect(sheet.getByLabel('Betreff')).toHaveValue(subject);
		await expect(sheet.getByText(email, { exact: true })).toBeVisible();
		await expect(sheet.locator('#m-body')).toHaveValue('Bis Dienstag');
		await expect(sheet.getByRole('button', { name: attachment + ' entfernen' })).toHaveCount(0);
	},
);
test('keeps long replies and earlier mail readable at 320 px', { tag: '@mail' }, async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 320, height: 844 });
	await page.goto('/#/mail');
	await page
		.getByRole('list', { name: 'Posteingang' })
		.getByRole('listitem')
		.first()
		.getByRole('button')
		.first()
		.click();
	const reply = page.getByRole('form', { name: 'Antworten' }).getByRole('textbox');
	const actions = page.getByRole('toolbar', { name: 'Aktionen für die Mail' });
	const nav = page.getByRole('navigation', { name: 'Schnellnavigation' });
	for (const width of [390, 320]) {
		await page.setViewportSize({ width, height: 844 });
		await expect(actions).toBeVisible();
		await expect(nav).toBeVisible();
		await expect
			.poll(async () => {
				const bar = (await actions.boundingBox())!;
				return Math.abs(bar.y + bar.height - (await nav.boundingBox())!.y);
			})
			.toBeLessThanOrEqual(1);
	}
	await actions.getByRole('button', { name: 'Antworten' }).click();
	await expect(reply).toBeFocused();
	const body = 'Terminnummer-'.repeat(30);
	await reply.fill(body);
	await reply.press('ControlOrMeta+Enter');
	const article = page.getByRole('article').first();
	await expect(article).toContainText(body);
	const toggle = page.locator('details summary').first();
	await expect(toggle.locator('button, a, [role="button"], [tabindex]')).toHaveCount(0);
	await toggle.press('Enter');
	await expect(page.locator('details[open]').first()).toBeVisible();
	expect(
		await article.evaluate(
			(el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth,
		),
	).toBe(true);
});

test(
	'fits the conversation and reply action next to the tablet navigation',
	{ tag: ['@mail', '@layout'] },
	async ({ page }) => {
		await page.setViewportSize({ width: 1024, height: 900 });
		await signIn(page);
		await page.goto('/#/mail');
		const inbox = page.getByRole('list', { name: 'Posteingang' });
		const row = inbox.getByRole('listitem').first();
		const message = row.getByRole('button').first();
		await message.hover();
		const star = row.getByRole('button', { name: 'Markieren', exact: true });
		await expect(star).toBeVisible();
		// Hover actions need their own space, including when the navigation is open.
		const bounds = await message.boundingBox();
		expect(bounds!.x + bounds!.width).toBeLessThanOrEqual((await star.boundingBox())!.x);
		await message.click();
		const reader = page.getByRole('article').first();
		const reply = reader.getByRole('button', { name: 'Antworten', exact: true });
		for (const width of [1440, 1280, 1152, 1024, 900, 768]) {
			await page.setViewportSize({ width, height: 900 });
			await expect(reply).toBeVisible();
			await expect.poll(() => reader.evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(320);
			await expect.poll(() => reader.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
			await expect
				.poll(() =>
					reply.evaluate((el) => {
						const rect = el.getBoundingClientRect();
						return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
					}),
				)
				.toBe(true);
		}
		await reply.click();
		await expect(page.getByRole('dialog', { name: 'Antworten' })).toBeVisible();
	},
);
