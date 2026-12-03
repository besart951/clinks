import { expect, test, type Locator, type Page } from '@playwright/test';

/** Signs in to the in-browser mock with a demo account, without simulated latency or failures. */
export async function signIn(page: Page, email = 'besi@stille.ch') {
	// Demo visits exist on weekdays. Keep the mock calendar reproducible on every CI run.
	await page.clock.install({ time: new Date('2026-11-23T09:00:00Z') });
	await page.goto('/');
	await page.evaluate(() => {
		localStorage.clear();
		localStorage.setItem(
			'clinks.workspace.network',
			JSON.stringify({ minLatency: 0, maxLatency: 0, failureRate: 0, simulateOffline: false }),
		);
	});
	await page.goto('/#/login');
	await page.getByLabel('E-Mail-Adresse').fill(email);
	await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL(/#\/dashboard/);
}

export /** Another demo account in the same browser, keeping the demo data as it is. */
async function switchAccount(page: Page, email: string) {
	await page.getByRole('button', { name: 'Kontomenü' }).click();
	await page.getByRole('menuitem', { name: 'Abmelden' }).click();
	await expect(page).toHaveURL(/#\/login/);
	await page.getByLabel('E-Mail-Adresse').fill(email);
	await page.getByLabel('Passwort', { exact: true }).fill('demo1234');
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL(/#\/dashboard/);
}

/** A toast sits over the action row at the bottom right and pauses while hovered: move away until it is gone. */
export async function waitForToastGone(page: Page, text: string) {
	await expect(page.getByText(text)).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(page.getByText(text)).toBeHidden({ timeout: 10_000 });
}

/** Native drag and drop in small steps, like a real mouse; a direct jump does not always start the drag. */
/** Drags with the mouse; `at` is where on the target to let go, as fractions of its size (default: centre). */
export async function dragOnto(page: Page, source: Locator, target: Locator, at = { x: 0.5, y: 0.5 }) {
	const from = (await source.boundingBox())!;
	const to = (await target.boundingBox())!;
	await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
	await page.mouse.down();
	await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 5 });
	await page.mouse.move(to.x + to.width * at.x, to.y + to.height * at.y, { steps: 10 });
	await page.mouse.up();
}

/** Reveals a section of the contact sheet; its menu is portalled outside the dialog. */
export async function addContactField(page: Page, name: string) {
	await page.getByRole('dialog').getByRole('button', { name: 'Feld hinzufügen' }).click();
	await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Opens an empty section of the contact page from «Feld hinzufügen» under the master data. */
export async function addContactSection(page: Page, name: string) {
	const master = page.locator('section').filter({ has: page.getByRole('button', { name: 'Stammdaten' }) });
	await master.getByRole('button', { name: 'Feld hinzufügen' }).click();
	await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Record consent on a two-address contact and check the choice fits touch and desktop screens. */
export async function selectNewsletterAddress(page: Page, original: string, second: string) {
	const points = page.locator('section').filter({ has: page.getByRole('button', { name: /^Kontaktpunkte/ }) });
	await points.getByRole('button', { name: 'Kontaktpunkt hinzufügen' }).click();
	const point = page.getByRole('form', { name: 'Kontaktpunkt hinzufügen' });
	await point.getByRole('combobox', { name: 'Kontext' }).click();
	await page.getByRole('option', { name: 'Geschäftlich', exact: true }).click();
	await point.getByRole('textbox', { name: 'E-Mail' }).fill(second);
	const uploaded = process.env.VITE_API_URL
		? page.waitForResponse(
				(response) =>
					response.request().method() === 'POST' &&
					new URL(response.url()).pathname.endsWith('/sync/write') &&
					response.ok(),
			)
		: Promise.resolve();
	await point.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
	await expect(point).toBeHidden();
	await uploaded;

	await page.getByRole('button', { name: 'Einwilligung erfassen' }).click();
	const dialog = page.getByRole('dialog', { name: 'Einwilligung erfassen' });
	const choice = dialog.getByRole('radio', { name: original, exact: true });
	await expect(choice).not.toBeChecked();
	await expect(dialog.getByRole('radio', { name: second, exact: true })).not.toBeChecked();
	await expect(dialog.getByRole('button', { name: 'Abbrechen' })).toBeVisible();
	await choice.check();
	const previous = page.viewportSize()!;
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 700],
	]) {
		await page.setViewportSize({ width, height });
		await expect(choice).toBeVisible();
		const fits = await dialog.evaluate((el) => {
			const bounds = el.getBoundingClientRect();
			return bounds.left >= 0 && bounds.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
		});
		expect(fits).toBe(true);
		await page.screenshot({ path: test.info().outputPath('newsletter-' + width + '.png') });
	}
	await page.setViewportSize(previous);
	await dialog.getByLabel('Notiz').fill('Einwilligung für das private Postfach bestätigt');
	await dialog.getByRole('button', { name: 'Speichern' }).click();
	await expect(dialog).toBeHidden();
	const card = page
		.getByRole('region', { name: 'Newsletter' })
		.or(page.locator('section').filter({ hasText: /^Newsletter/ }));
	await expect(card.getByText(original, { exact: true }).first()).toBeVisible();
	await expect(card.getByText('Einwilligung für das private Postfach bestätigt', { exact: false })).toBeVisible();
}
