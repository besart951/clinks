import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');
test.use({ hasTouch: true });

async function addCategories(page: Page, count: number) {
	const category = (i: number) => 'Bewegungsprogramm ' + String(i).padStart(2, '0') + ' mit Hilfsmitteln für zu Hause';
	// Keep using the keyboard while the previous confirmations are over the controls.
	for (let i = 0; i < count; i++) {
		await page.getByRole('button', { name: 'Kategorie hinzufügen' }).press('Enter');
		const name = page.getByLabel('Kategoriename');
		await name.fill(category(i));
		await name.press('Enter');
		await expect(name).toHaveCount(0);
	}
	const saved = page.getByText(category(count - 1) + ' gespeichert');
	await expect(saved).toBeVisible();
	return saved;
}

async function expectClearAction(action: Locator) {
	await expect
		.poll(() =>
			action.evaluate((button) => {
				const box = button.getBoundingClientRect();
				const lift = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--action-bar'));
				const covers = [...document.querySelectorAll('[data-sonner-toast][data-removed="false"]')]
					.map((toast) => toast.getBoundingClientRect())
					.some(
						(toast) =>
							toast.left < box.right && toast.right > box.left && toast.top < box.bottom && toast.bottom > box.top,
					);
				return { lifted: lift >= innerHeight - box.top, covers };
			}),
		)
		.toEqual({ lifted: true, covers: false });
}

test(
	'keeps publishing reachable above pending confirmations when rotating a phone',
	{ tag: ['@media', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		const confirmation = await addCategories(page, 2);
		// Hover holds the stack open. Navigate by keyboard so a pointer move cannot dismiss it.
		await confirmation.hover();
		await page.getByRole('link', { name: 'Medien', exact: true }).first().press('Enter');
		await page.getByRole('button', { name: 'Beispiel-Playlists laden' }).press('Enter');
		await expect(page.locator('#playlist-title')).toHaveValue('Arme und Schultern');
		await page.setViewportSize({ width: 390, height: 844 });
		await page.locator('ol button[aria-current]').first().press('Enter');
		const pause = page.locator('#exercise-pauseSeconds');
		await pause.fill('15');
		await pause.blur();
		const publish = page.getByRole('button', { name: 'Änderungen veröffentlichen' });
		await expect(publish).toBeEnabled();
		for (const [width, height] of [
			[390, 844],
			[844, 390],
			[320, 700],
		]) {
			await page.setViewportSize({ width, height });
			await expect(publish).toBeInViewport({ ratio: 1 });
			await expectClearAction(publish);
			if (width < 768) {
				const target = await publish.evaluate((button) => {
					const bar = button.parentElement!;
					const style = getComputedStyle(bar);
					const available = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
					const { height, width } = button.getBoundingClientRect();
					return { height, unused: available - width };
				});
				expect(target.height).toBeGreaterThanOrEqual(44);
				expect(Math.abs(target.unused)).toBeLessThanOrEqual(1);
			}
		}
		await expect(confirmation).toBeVisible();
		await publish.tap();
		await expect(page.getByRole('status').filter({ hasText: 'Veröffentlicht' }).first()).toBeVisible();
		await page.reload();
		await expect(page.locator('ol').first()).toContainText('15s');
	},
);

test(
	'publishes immutable videos and reorders a playlist using a keyboard and touch',
	{ tag: '@media' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		await addCategories(page, 24);
		await page.getByRole('link', { name: 'Medien', exact: true }).first().click();
		const picker = (name: string) => page.getByRole('combobox', { name, exact: true });
		async function pick(name: string, label: string) {
			await picker(name).click();
			await page
				.getByRole('option', { name: new RegExp(label) })
				.first()
				.click();
		}
		await page.getByRole('button', { name: 'Videos verwalten' }).click();
		await pick('Verarbeitetes Video wählen', 'Beweglichkeit');
		// In a low window the action bar sticks to the bottom edge, where the toasts appear. They (here the category
		// confirmations, if they still show) rise above it instead of covering «Speichern».
		const viewport = page.viewportSize()!;
		await page.setViewportSize({ width: viewport.width, height: 640 });
		await expectClearAction(page.getByRole('button', { name: 'Speichern', exact: true }));
		await page.setViewportSize({ width: 390, height: 844 });
		const captions = page.locator('summary', { hasText: 'Untertitel (WebVTT)' });
		await captions.evaluate((row) => row.scrollIntoView({ block: 'center' }));
		expect((await captions.boundingBox())?.height).toBeGreaterThanOrEqual(32);
		const field = page.getByLabel('Untertitel (WebVTT)');
		// Complete each input path separately. A touch activation can still be pending on the next keyup.
		await captions.press('Space');
		await expect(field).toBeVisible();
		await page.keyboard.press('Tab');
		await expect(field).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(captions).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(field).toBeHidden();
		await captions.tap();
		await expect(field).toBeVisible();
		await captions.tap();
		await expect(field).toBeHidden();
		await page.setViewportSize(viewport);
		const title = page.getByLabel('Titel', { exact: true });
		const longTitle = 'Beweglichkeit mit besonders ausführlicher Übungsanleitung für den Alltag zu Hause';
		async function save() {
			await page.getByRole('button', { name: 'Speichern', exact: true }).click();
			await expect(page.getByText('Fassung gespeichert')).toBeVisible();
		}
		async function publish() {
			await page.getByRole('button', { name: 'Fassung veröffentlichen' }).click();
			await expect(page.getByRole('button', { name: 'Fachlich sperren' })).toBeVisible();
		}
		await title.fill(longTitle);
		await save();
		await publish();
		await title.fill('Zweite Anleitung');
		await save();
		await publish();
		await page.getByRole('button', { name: 'Playlists', exact: false }).first().click();
		await page.getByRole('button', { name: 'Neue Playlist' }).click();
		const playlist = page.locator('#playlist-title');
		await expect(playlist).toBeFocused();
		await playlist.fill('Übungsfolge');
		await page.getByRole('button', { name: 'Playlist anlegen' }).click();
		await page.locator('summary', { hasText: 'Angaben und Zugriff' }).click();
		await pick('Kategorien', 'Bewegungsprogramm 08');
		await expect(page.getByRole('button', { name: /Bewegungsprogramm 08.* entfernen/ })).toBeVisible();
		await page.getByRole('button', { name: 'Körperregion ergänzen' }).click();
		await page.getByLabel('Körperregion', { exact: true }).fill('Schulter');
		await page.keyboard.press('Enter');
		await expect(page.getByRole('button', { name: 'Körperregion ändern: Schulter' })).toBeVisible();
		await page.locator('summary', { hasText: 'Angaben und Zugriff' }).click();
		await pick('Video zur Playlist hinzufügen', longTitle);
		await page.getByRole('button', { name: 'Übung hinzufügen', exact: true }).click();
		await pick('Video zur Playlist hinzufügen', 'Zweite Anleitung');
		const list = page.locator('ol').first(),
			rows = list.getByRole('listitem');
		const grip = (row: number) => rows.nth(row).getByRole('button', { name: / verschieben$/ });
		await grip(0).focus();
		await page.keyboard.press('Space');
		await expect(grip(0)).toHaveAttribute('aria-pressed', 'true');
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('Space');
		await expect(rows.first()).toContainText('Zweite Anleitung');
		await expect(page.getByRole('status').filter({ hasText: 'Position 2 von 2' })).toBeAttached();
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			await expect(playlist).toBeVisible();
			expect(
				await page
					.locator('form')
					.first()
					.evaluate((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('playlist-' + width + '.png') });
		}
		await page.setViewportSize({ width: 390, height: 844 });
		// Drag the first row's grip below the second row (centred, clear of the sticky footer).
		await rows.nth(1).evaluate((row) => row.scrollIntoView({ block: 'center' }));
		const from = (await grip(0).boundingBox())!,
			target = (await rows.nth(1).boundingBox())!;
		await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(from.x + from.width / 2, target.y + target.height - 4, { steps: 8 });
		await page.mouse.up();
		await expect(rows.first()).toContainText(longTitle);
		await rows.first().locator('button[aria-current]').click();
		await page.locator('#exercise-pauseSeconds').fill('15');
		await page.locator('#exercise-pauseSeconds').blur();
		await page.getByRole('button', { name: 'Änderungen veröffentlichen' }).click();
		await expect(page.getByRole('status').filter({ hasText: 'Veröffentlicht' }).first()).toBeVisible();
		await page.reload();
		await expect(rows.first()).toContainText(longTitle);
		await expect(rows.first()).toContainText('15s');
		await page.locator('summary', { hasText: 'Angaben und Zugriff' }).click();
		const block = page.getByRole('button', { name: 'Fachlich sperren' });
		const dialog = page.getByRole('dialog', { name: 'Alle Fassungen sperren' });
		const confirm = dialog.getByRole('button', { name: 'Alle Fassungen sperren' });
		await page.setViewportSize({ width: 320, height: 700 });
		await block.tap();
		await expect(dialog.getByText(/Aktive Pläne/)).toBeVisible();
		const cancel = dialog.getByRole('button', { name: 'Abbrechen' });
		await expect(cancel).toBeFocused();
		const height = await confirm.evaluate((button) => parseFloat(getComputedStyle(button).height));
		expect(height).toBeGreaterThanOrEqual(44);
		expect(await cancel.evaluate((button) => parseFloat(getComputedStyle(button).height))).toBe(height);
		await expect(confirm).toBeInViewport({ ratio: 1 });
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(block).toBeFocused();
		await block.press('Enter');
		await expect(confirm).toBeEnabled();
		await confirm.tap();
		await expect(page.getByText('Fachlich gesperrt', { exact: true }).first()).toBeVisible();
	},
);

test(
	'finds media in the navigation instead of the patient list and the plan',
	{ tag: ['@media', '@physio', '@spitex'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/physio');
		const header = page.locator('main header').first();
		await expect(header.getByRole('link', { name: /Videoredaktion|Videoangebote|Inhalte/ })).toHaveCount(0);
		await page.getByRole('link', { name: 'Medien', exact: true }).first().click();
		await expect(page).toHaveURL(/#\/media\/physio$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Medien' })).toBeVisible();
		await page.getByRole('link', { name: 'Angebote', exact: true }).click();
		await expect(page).toHaveURL(/#\/media\/physio\/offers$/);
		await page.getByRole('link', { name: 'Inhalte', exact: true }).click();
		await expect(page).toHaveURL(/#\/media\/physio$/);
		await expect(page.getByText('Benenne deine Playlist', { exact: false })).toBeVisible();
	},
);
