import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises the persistent local demo');
test.use({ hasTouch: true });
test(
	'publishes immutable videos and reorders a playlist using a keyboard and touch',
	{ tag: '@media' },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		// By keyboard: the confirmations stack up in the corner where the buttons are.
		for (let i = 0; i < 24; i++) {
			await page.getByRole('button', { name: 'Kategorie hinzufügen' }).focus();
			await page.keyboard.press('Enter');
			const name = page.getByLabel('Kategoriename');
			await name.fill('Bewegungsprogramm ' + String(i).padStart(2, '0') + ' mit Hilfsmitteln für zu Hause');
			// Each category saves on its own (Enter submits its form).
			await name.press('Enter');
			await expect(name).toHaveCount(0);
		}
		await expect(page.getByText('Bewegungsprogramm 23 mit Hilfsmitteln für zu Hause gespeichert')).toBeVisible();
		await page.getByRole('link', { name: 'Medien', exact: true }).first().click();
		const picker = (name: string) => page.getByRole('combobox', { name, exact: true });
		async function pick(name: string, label: string) {
			await picker(name).click();
			await page
				.getByRole('option', { name: new RegExp(label) })
				.first()
				.click();
		}
		await pick('Verarbeitetes Video wählen', 'Beweglichkeit');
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
		await page.getByRole('button', { name: 'Playlist erstellen' }).click();
		await title.fill('Übungsfolge');
		await pick('Kategorien', 'Bewegungsprogramm 08');
		await pick('Videofassung hinzufügen', longTitle);
		await pick('Videofassung hinzufügen', 'Zweite Anleitung');
		const list = page.locator('form ol').first(),
			rows = list.getByRole('listitem');
		await rows.first().getByRole('button', { name: 'Nach unten' }).focus();
		await page.keyboard.press('Enter');
		await expect(rows.first()).toContainText('Zweite Anleitung');
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
			[844, 390],
		]) {
			await page.setViewportSize({ width, height });
			await expect(title).toBeVisible();
			expect(
				await page
					.locator('form')
					.evaluate((e) => e.getBoundingClientRect().right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1),
			).toBe(true);
			await page.screenshot({ path: test.info().outputPath('playlist-' + width + '.png') });
		}
		await page.setViewportSize({ width: 390, height: 844 });
		await rows.first().getByRole('button', { name: 'Nach unten' }).tap();
		await expect(rows.first()).toContainText(longTitle);
		await rows.first().getByLabel('Pause danach (Sekunden)').fill('15');
		await save();
		await publish();
		await page.reload();
		await pick('Entwurf bearbeiten', 'Übungsfolge');
		await expect(rows.first()).toContainText(longTitle);
		await expect(rows.first().getByLabel('Pause danach (Sekunden)')).toHaveValue('15');
		await page.getByRole('button', { name: 'Fachlich sperren' }).click();
		await expect(page.getByText('Aktive Pläne', { exact: false })).toBeVisible();
		await page.getByRole('button', { name: 'Alle Fassungen sperren' }).click();
		await expect(page.getByText('Fachlich gesperrt', { exact: true })).toBeVisible();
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
		await expect(page.getByText('Wähle ein Video oder eine Playlist', { exact: false })).toBeVisible();
	},
);
