import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses the opt-in example playlists');
test(
	'previews and edits a playlist in place without changing its published version',
	{ tag: ['@media', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/media/physio');
		const button = (name: string) => page.getByRole('button', { name, exact: true });
		await button('Beispiel-Playlists laden').click();
		const title = page.getByLabel('Titel', { exact: true });
		await expect(title).toHaveValue('Arme und Schultern');
		const video = page.locator('video');
		await expect(video).toHaveAccessibleName('Arme heben');
		await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
		for (const [width, height] of [
			[1440, 900],
			[390, 844],
			[320, 700],
		]) {
			await page.setViewportSize({ width, height });
			await expect(page.locator('form').first()).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
			await page.screenshot({ path: test.info().outputPath('studio-' + width + '.png'), fullPage: true });
		}
		await button('Patientenansicht').click();
		await expect(title).toHaveCount(0);
		await expect(page.getByRole('switch')).toHaveCount(0);
		await page
			.getByRole('listitem')
			.getByRole('button', { name: /Arme beugen/ })
			.first()
			.click();
		await expect(video).toHaveAccessibleName('Arme beugen');
		await page.screenshot({ path: test.info().outputPath('preview.png'), fullPage: true });
		await button('Zur Bearbeitung').click();
		await page.setViewportSize({ width: 1440, height: 900 });
		await title.fill('Neue Fassung');
		await page.getByRole('button', { name: /Bewegungspause/ }).click();
		await expect(page.getByRole('alert')).toContainText('Speichere oder verwerfe');
		await expect(title).toHaveValue('Neue Fassung');
		await page.locator('summary').filter({ hasText: 'Titelbild' }).click();
		await video.evaluate(async (v) => {
			const el = v as HTMLVideoElement;
			await el.play();
			el.pause();
		});
		await button('Videobild übernehmen').click();
		await expect(page.locator('summary img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
		await button('Speichern').click();
		await expect(page.getByText('Fassung gespeichert', { exact: true })).toBeVisible();
		await button('Person zuweisen').click();
		await expect(page.getByText('Arme und Schultern', { exact: true })).toBeVisible();
		await expect(page.getByRole('combobox', { name: 'Patientin oder Patient' })).toBeVisible();
		await page.reload();
		await expect(title).toHaveValue('Neue Fassung');
		await expect(page.locator('summary img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
		await button('Playlist erstellen').click();
		await title.fill('Morgenprogramm');
		await button('Speichern').click();
		await expect(page.getByText('Fassung gespeichert', { exact: true })).toBeVisible();
		const card = page.getByLabel('Titel auf der Karte', { exact: true });
		await expect(card).toHaveValue('Morgenprogramm');
		await expect(card).toBeInViewport({ ratio: 1 });
		await button('Videothek').click();
		await expect(page.getByRole('switch', { name: 'Persönliche Zuweisungen' })).toBeVisible();
	},
);

test(
	'assigns the open playlist inline and plays its pinned clips in the separate patient session',
	{ tag: ['@media', '@physio'] },
	async ({ page, context }) => {
		await signIn(page);
		await page.goto('/#/media/physio');
		const button = (name: string) => page.getByRole('button', { name, exact: true });
		await button('Videothek').click();
		await page.getByRole('switch', { name: 'Persönliche Zuweisungen' }).check();
		await expect(page.getByText('Persönliche Zuweisungen gespeichert')).toBeVisible();
		await button('Videothek').click();
		await button('Beispiel-Playlists laden').click();
		await button('Italienisch').click();
		await page.getByLabel('Titel', { exact: true }).fill('Braccia e spalle');
		await button('Speichern').click();
		await button('Fassung veröffentlichen').click();
		await expect(page.getByText('Veröffentlicht', { exact: true }).first()).toBeVisible();
		await button('Person zuweisen').click();
		await page.getByRole('combobox', { name: 'Patientin oder Patient' }).click();
		const patient = page.getByRole('option', { name: /@/ }).first();
		const email = (await patient.innerText()).match(/[\w.+-]+@[\w.-]+/)![0];
		await patient.click();
		await button('Zugang einladen').click();
		const link = await page.getByRole('link', { name: 'Demo-Einladung öffnen' }).getAttribute('href');
		const guest = await context.newPage();
		await guest.goto('/' + link);
		await guest.getByLabel('E-Mail-Adresse').fill(email);
		await guest.getByRole('button', { name: 'Code anfordern' }).click();
		await guest.getByLabel('Bestätigungscode').fill('000000');
		await guest.getByRole('button', { name: 'Code bestätigen' }).click();
		await expect(guest.getByText('Sie sind angemeldet.')).toBeVisible();
		await button('Aktualisieren').click();
		await button('Inhalte zuweisen').click();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		const assignment = page.getByRole('form', { name: 'Inhalte zuweisen' });
		await expect(assignment.getByText('1. Arme und Schultern')).toBeVisible();
		await assignment.getByRole('button', { name: 'Bestätigen' }).click();
		await expect(page.getByText('Änderung gespeichert.')).toBeVisible();
		await guest.reload();
		await expect(guest.getByRole('heading', { name: 'Arme und Schultern' })).toBeVisible();
		await guest.getByRole('combobox', { name: 'Textsprache' }).selectOption('it');
		await expect(guest.getByRole('heading', { name: 'Braccia e spalle' })).toBeVisible();
		await expect(guest.getByRole('button', { name: 'Person zuweisen' })).toHaveCount(0);
		await guest.getByRole('button', { name: 'Wiedergabe starten' }).click();
		await expect(guest.locator('video')).toHaveAccessibleName('Arme heben');
		await guest.getByRole('button', { name: /Arme beugen/ }).click();
		await expect(guest.locator('video')).toHaveAccessibleName('Arme beugen');
		await guest.setViewportSize({ width: 390, height: 844 });
		await guest.screenshot({ path: test.info().outputPath('personal.png'), fullPage: true });
	},
);

test(
	'keeps a translated playlist across tabs and confirms every added source',
	{ tag: ['@media', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/media/physio');
		const button = (name: string) => page.getByRole('button', { name, exact: true });
		const title = page.getByLabel('Titel', { exact: true });
		const card = page.getByLabel('Titel auf der Karte', { exact: true });
		const save = async () => {
			await button('Speichern').click();
			await expect(page.getByText('Fassung gespeichert', { exact: true })).toBeVisible();
		};
		const switchTabs = async () => {
			await page.getByRole('link', { name: 'Angebote', exact: true }).click();
			await expect(page).toHaveURL(/\/offers$/);
			await page.getByRole('link', { name: 'Inhalte', exact: true }).click();
			await expect(title).toBeVisible();
		};
		await button('Playlist erstellen').click();
		await expect(title).toBeFocused();
		await title.fill('Training');
		await expect(card).toHaveValue('Training');
		await card.click();
		await card.fill('Training im Sitzen');
		await expect(title).toHaveValue('Training im Sitzen');
		await button('Französisch').click();
		await title.fill('En position assise');
		await switchTabs();
		await expect(title).toHaveValue('En position assise');
		await button('Deutsch').click();
		await expect(title).toHaveValue('Training im Sitzen');
		await page.screenshot({ path: test.info().outputPath('create.png') });
		await save();
		const add = page.getByRole('combobox', { name: 'Video zur Playlist hinzufügen' });
		await page.getByLabel('Kurzanleitung', { exact: true }).fill('Aufrecht sitzen');
		await add.click();
		await page.getByRole('option', { name: /Beweglichkeit/ }).click();
		await expect(page.getByText(/noch nicht in der Playlist/)).toBeVisible();
		await button('Privat veröffentlichen und hinzufügen').click();
		await expect(page.getByRole('status').filter({ hasText: /hinzugefügt/ })).toBeVisible();
		const rows = page.locator('form ol').first().getByRole('listitem');
		await expect(rows).toHaveCount(1);
		await button('Körperregion ergänzen').click();
		const region = page.getByLabel('Körperregion', { exact: true });
		await region.fill('Hand');
		await region.press('Enter');
		await button('Körperregion ergänzen').click();
		await region.fill('Schulter');
		await region.press('Enter');
		await switchTabs();
		await expect(rows).toHaveCount(1);
		await expect(page.getByLabel('Kurzanleitung', { exact: true })).toHaveValue('Aufrecht sitzen');
		await expect(button('Körperregion ändern: Hand')).toBeVisible();
		await save();
		await page.reload();
		await expect(title).toHaveValue('Training im Sitzen');
		await button('Französisch').click();
		await expect(title).toHaveValue('En position assise');
		await expect(rows).toHaveCount(1);
		await page.setViewportSize({ width: 390, height: 844 });
		await button('Körperregion ergänzen').click();
		await expect(button('Schulter')).toBeVisible();
		await region.fill('han');
		await expect(button('Schulter')).toHaveCount(0);
		await button('Hand').click();
		await expect(button('Körperregion ändern: Hand')).toBeVisible();
		await add.click();
		await page.getByRole('option', { name: /Beweglichkeit/ }).click();
		await expect(rows).toHaveCount(2);
		await expect(page.getByRole('alert')).toHaveCount(0);
		await page.screenshot({ path: test.info().outputPath('edit.png'), fullPage: true });
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	},
);
