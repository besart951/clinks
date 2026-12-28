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
		const title = page.locator('#playlist-title');
		await expect(title).toHaveValue('Arme und Schultern');
		const video = page.locator('video');
		await expect(video).toHaveAccessibleName('Arme heben');
		await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.screenshot({ path: test.info().outputPath('desktop.png') });
		await page.getByText('Dunkel', { exact: true }).first().click();
		await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
		await page.screenshot({ path: test.info().outputPath('studio-dark.png') });
		await page.getByText('Hell', { exact: true }).first().click();
		await title.fill('Neue Fassung');
		await page.getByRole('button', { name: /Bewegungspause/ }).click();
		await page.getByRole('button', { name: 'Neue Fassung' }).click();
		await expect(title).toHaveValue('Neue Fassung');
		await page.locator('summary').filter({ hasText: 'Titelbild' }).click();
		await video.evaluate(async (v) => {
			const el = v as HTMLVideoElement;
			await el.play();
			el.pause();
		});
		await button('Videobild übernehmen').click();
		await expect(page.locator('summary img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
		await expect(page.getByText('Entwurf gespeichert').first()).toBeVisible();
		await button('Person zuweisen').click();
		await expect(page.getByRole('combobox', { name: 'Patientin oder Patient' })).toBeVisible();
		await page.reload();
		await expect(title).toHaveValue('Neue Fassung');
		await expect(page.locator('summary img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
		await button('Patientenansicht').click();
		await expect(title).toHaveCount(0);
		await expect(page.getByRole('switch')).toHaveCount(0);
		await page
			.getByRole('button', { name: /Arme beugen/ })
			.first()
			.click();
		await expect(video).toHaveAccessibleName('Arme beugen');
		await button('Zur Bearbeitung').click();
		for (const [width, height] of [
			[1440, 900],
			[768, 1024],
			[390, 844],
			[320, 700],
		]) {
			await page.setViewportSize({ width, height });
			await expect(title).toBeVisible();
			await page.locator('button[aria-current]').filter({ hasText: 'Arme beugen' }).first().click();
			await expect(video).toHaveAccessibleName('Arme beugen');
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
			await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(1);
			if (width < 768) {
				const publish = button('Änderungen veröffentlichen');
				await expect(publish).toBeInViewport({ ratio: 1 });
				await expect
					.poll(async () => {
						const box = await publish.boundingBox();
						return box ? box.y + box.height : Infinity;
					})
					.toBeLessThanOrEqual(height - 56);
			}
			await page.screenshot({ path: test.info().outputPath('studio-' + width + '.png') });
			if (width < 1000) {
				await expect(button('Alle Übungen')).toBeInViewport();
				await button('Alle Übungen').click();
				await expect(page.locator('button[aria-current="true"]').filter({ hasText: 'Arme beugen' })).toBeFocused();
			}
		}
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
		await page.locator('#playlist-title').fill('Braccia e spalle');
		await button('Änderungen veröffentlichen').first().click();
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

		// The studio links directly to affected plans. Following the link must leave the plan active, with its actions next.
		await guest.close();
		await page.reload();
		await page.locator('summary', { hasText: 'Angaben und Zugriff' }).click();
		await button('Fachlich sperren').click();
		const review = page.getByRole('dialog', { name: 'Alle Fassungen sperren' });
		const active = review.getByRole('link', { name: /^Plan .* bis / });
		await expect(active).toBeVisible();
		await page.setViewportSize({ width: 390, height: 844 });
		await active.press('Enter');
		const plan = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Arme und Schultern' }) });
		await expect(plan).toBeFocused();
		await expect(plan).toBeInViewport();
		await page.keyboard.press('Tab');
		const actions = plan.getByRole('button', { name: /Aktionen für/ });
		await expect(actions).toBeFocused();
		for (const width of [390, 320]) {
			await page.setViewportSize({ width, height: 844 });
			for (const target of [actions, button('Inhalte zuweisen')]) {
				await expect(target).toBeVisible();
				const box = await target.boundingBox();
				expect(box?.height).toBeGreaterThanOrEqual(44);
				expect(box?.width).toBeGreaterThanOrEqual(44);
			}
		}
		await actions.click();
		await expect(page.getByRole('menu')).toBeVisible();
	},
);

test(
	'keeps a translated playlist across tabs and confirms every added source',
	{ tag: ['@media', '@physio'] },
	async ({ page }) => {
		await signIn(page);
		await page.goto('/#/media/physio');
		const button = (name: string) => page.getByRole('button', { name, exact: true });
		const title = page.locator('#playlist-title');
		const card = page.getByLabel('Titel auf der Karte', { exact: true });
		await button('Beispiel-Playlists laden').click();
		await expect(title).toHaveValue('Arme und Schultern');
		const switchTabs = async () => {
			await page.getByRole('link', { name: 'Angebote', exact: true }).click();
			await expect(page).toHaveURL(/\/offers$/);
			await page.getByRole('link', { name: 'Inhalte', exact: true }).click();
			await expect(title).toBeVisible();
		};
		await button('Neue Playlist').click();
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
		await button('Playlist anlegen').click();
		const add = page.getByRole('combobox', { name: 'Video zur Playlist hinzufügen' });
		await add.click();
		await page
			.getByRole('option', { name: /Arme heben/ })
			.first()
			.click();
		const rows = page.locator('ol').first().getByRole('listitem');
		await expect(rows).toHaveCount(1);
		await expect(page.locator('#exercise-title')).toBeFocused();
		await page.locator('#exercise-instructions').fill('Aufrecht sitzen');
		await button('Körperregion ergänzen').last().click();
		const region = page.getByLabel('Körperregion', { exact: true });
		await region.fill('Hand');
		await region.press('Enter');
		await switchTabs();
		await expect(page.locator('#exercise-instructions')).toHaveValue('Aufrecht sitzen');
		await expect(button('Körperregion ändern: Hand')).toBeVisible();
		await expect(page.getByText('Entwurf gespeichert').first()).toBeVisible();
		await page.reload();
		await expect(title).toHaveValue('Training im Sitzen');
		await button('Französisch').click();
		await expect(title).toHaveValue('En position assise');
		await button('Übung hinzufügen').click();
		await add.click();
		await page
			.getByRole('option', { name: /Arme heben/ })
			.first()
			.click();
		await expect(rows).toHaveCount(2);
		await expect(page.locator('#exercise-instructions')).toHaveValue('');
		await button('Körperregion ergänzen').last().click();
		await region.fill('han');
		await button('Hand').click();
		await expect(button('Körperregion ändern: Hand')).toBeVisible();
		await expect(page.getByRole('alert')).toHaveCount(0);
	},
);
