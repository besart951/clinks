import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';
test.skip(!!process.env.VITE_API_URL, 'Exercises synthetic published demo media');
test(
	'an anonymous visitor can play an opted-in version and loses its deep link when the practice withdraws it',
	{ tag: '@media' },
	async ({ page, browser }) => {
		await signIn(page);
		await page.goto('/#/settings/media');
		await page.getByRole('switch', { name: 'Öffentlicher Katalog' }).check();
		await page.getByLabel('Name der Bibliothek').fill('Übungen daheim');
		await page.getByLabel('Name der Bibliothek').press('Enter');
		await expect(page.getByText('Name der Bibliothek gespeichert')).toBeVisible();
		const catalogUrl = await page.getByRole('link', { name: 'Öffentliche Videothek öffnen' }).getAttribute('href');
		expect(catalogUrl).toBeTruthy();
		await page.goto('/#/media/physio');
		await page.getByRole('button', { name: 'Videos verwalten' }).click();
		await page.getByRole('combobox', { name: 'Verarbeitetes Video wählen' }).click();
		await page.getByRole('option', { name: /Beweglichkeit/ }).click();
		await page.getByRole('button', { name: 'Französisch', exact: true }).click();
		await page.getByLabel('Titel', { exact: true }).fill('Mobilité');
		await page.getByLabel('Kurzanleitung', { exact: true }).fill('Lever la main');
		await page.getByRole('button', { name: 'Deutsch', exact: true }).click();
		await page.getByRole('switch', { name: 'Im öffentlichen Katalog auffindbar' }).check();
		await page.getByRole('switch', { name: 'Kostenlose Vollwiedergabe erlauben' }).check();
		await page.getByRole('button', { name: 'Speichern', exact: true }).click();
		await expect(page.getByText('Fassung gespeichert', { exact: true })).toBeVisible();
		await page
			.getByRole('button', { name: /^Sprachen/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: 'English' }).click();
		await expect(page.getByText('Version saved', { exact: true })).toBeVisible();
		await page
			.getByRole('button', { name: /^Languages/ })
			.first()
			.click();
		await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
		await page.getByRole('button', { name: 'Fassung veröffentlichen' }).click();
		await expect(page.getByRole('button', { name: 'Fachlich sperren' })).toBeVisible();
		async function isolatedGuest(url: string) {
			const published = await page.evaluate(() => localStorage.getItem('clinks.demo.public-media.v1'));
			const tab = await browser.newPage();
			await tab.addInitScript((records) => {
				if (records) localStorage.setItem('clinks.demo.public-media.v1', records);
			}, published);
			await tab.goto(url);
			return tab;
		}
		const guest = await isolatedGuest(new URL('/' + catalogUrl, page.url()).href);
		const content = guest.getByRole('combobox', { name: 'Textsprache' });
		await content.selectOption('fr');
		await expect(guest.getByRole('link', { name: /Mobilité/ })).toBeVisible();
		await content.selectOption('de');
		const card = guest.getByRole('link', { name: /Beweglichkeit/ });
		await expect(card.locator('time')).toHaveAttribute('datetime', 'PT62S');
		await expect(card.locator('time')).toContainText('01:02');
		await guest.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
		await guest.getByRole('link', { name: /Beweglichkeit/ }).click();
		await expect(guest).toHaveURL(/#\/library\/[^/]+\/physio\/video\/[^/]+$/u);
		const link = guest.url();
		const runtime = guest.locator('article time');
		await expect(runtime).toHaveAttribute('datetime', 'PT62S');
		await expect(runtime).toContainText('Duration');
		await expect(runtime).toContainText('01:02');
		await expect(guest.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
		await expect(guest.getByRole('main')).toHaveAttribute('lang', 'en-US');
		await guest.getByRole('link', { name: 'Video library', exact: true }).click();
		await expect(guest.getByRole('combobox', { name: 'Language', exact: true })).toHaveValue('en-US');
		await expect(guest.getByRole('combobox', { name: 'Video language', exact: true })).toHaveValue('');
		await guest.getByRole('link', { name: /Beweglichkeit/ }).click();
		await expect(guest).toHaveURL(link);
		await guest.getByRole('combobox', { name: 'Language', exact: true }).selectOption('de-CH');
		await expect(guest).toHaveURL(link);
		const title = (await guest.getByRole('heading', { level: 1 }).innerText()).trim();
		await guest.getByRole('button', { name: 'Wiedergabe starten' }).click();
		await expect(guest.locator('video')).toBeVisible();
		await expect(runtime).toContainText('Laufzeit');
		await expect(runtime).toContainText('01:02');
		await expect(guest.getByRole('button', { name: 'Wiedergabe starten', exact: true })).toHaveCount(0);
		await expect(guest.getByText(title, { exact: true })).toHaveCount(1);
		for (const width of [320, 1440]) {
			await guest.setViewportSize({ width, height: width === 320 ? 700 : 900 });
			expect(await guest.locator('main').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
			await guest.screenshot({ path: test.info().outputPath('playing-' + width + '.png') });
		}
		const media = guest.locator('video');
		await expect(media).toHaveAccessibleName(title);
		const playing = await media.elementHandle();
		await guest.getByRole('combobox', { name: 'Sprache', exact: true }).selectOption('en-US');
		await expect(guest.getByRole('link', { name: 'Video library', exact: true })).toBeVisible();
		expect(await playing.evaluate((video) => video.isConnected)).toBe(true);
		await expect(guest).toHaveURL(link);
		await media.evaluate(async (n: HTMLVideoElement) => {
			n.muted = true;
			await n.play();
		});
		await expect.poll(() => media.evaluate((n: HTMLVideoElement) => n.ended), { timeout: 15_000 }).toBe(true);
		await page.getByRole('button', { name: 'Fachlich sperren' }).click();
		await page.getByRole('button', { name: 'Alle Fassungen sperren' }).click();
		await expect(page.getByText('Fachlich gesperrt', { exact: true })).toBeVisible();
		await guest.close();
		const reopened = await isolatedGuest(link);
		await expect(reopened.getByRole('alert')).toContainText('nicht verfügbar');
		await expect(reopened.locator('video')).toHaveCount(0);
		await reopened.close();
	},
);
test('catalog filters and pagination stay usable on desktop and small phones', { tag: '@media' }, async ({ page }) => {
	const tenant = '018dd182-0f11-711c-85b3-f91c47230001',
		category = '018dd182-0f11-711c-85b3-f91c47230002';
	await page.addInitScript(
		({ tenant, category }) => {
			const entries = Array.from({ length: 38 }, (_, i) => ({
				id: '018dd182-0f11-711c-85b3-' + String(i + 100).padStart(12, '0'),
				kind: i === 2 ? 'playlist' : 'video',
				title: 'Bewegung ' + String(i).padStart(2, '0') + ' – Anleitung für zu Hause mit einfachen Hilfsmitteln',
				language: i % 2 ? 'fr-CH' : 'de-CH',
				durationSeconds: [4, 62, 3667, 0][i] ?? 120,
				free: false,
				poster: false,
				instructions: '',
				clips: [],
				trailer: null,
				restrictedEntries: 0,
				categories: [category],
			}));
			localStorage.setItem(
				'clinks.demo.public-media.v1',
				JSON.stringify({
					[tenant + '/physio']: {
						name: 'Übungen daheim',
						practice: 'Testpraxis',
						sales: false,
						bookingUrl: null,
						categories: [{ id: category, name: 'Beweglichkeit am Arbeitsplatz' }],
						languages: ['de-CH', 'fr-CH'],
						entries,
						offers: [],
					},
				}),
			);
		},
		{ tenant, category },
	);
	await page.goto('/#/library/' + tenant + '/physio');
	const clip = page.getByRole('link', { name: /Bewegung 00/ });
	await expect(clip.locator('time')).toContainText('00:04');
	const program = page.getByRole('link', { name: /Bewegung 02/ });
	await expect(program.locator('time')).toContainText('1:01:07');
	const unknown = page.getByRole('link', { name: /Bewegung 03/ });
	await expect(unknown).toBeVisible();
	await expect(unknown.locator('time')).toHaveCount(0);
	await page.getByRole('button', { name: 'Weitere Ergebnisse' }).click();
	await expect(page.getByRole('link', { name: /Bewegung 24/ })).toBeVisible();
	await page.getByLabel('Videos und Playlists suchen').fill('31');
	await expect(page.getByRole('link', { name: /Bewegung 31/ })).toBeVisible();
	await page.getByRole('combobox', { name: 'Kategorien' }).click();
	await page.getByRole('option', { name: /Beweglichkeit/ }).click();
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[320, 700],
		[844, 390],
	]) {
		await page.setViewportSize({ width, height });
		await expect(page.getByRole('link', { name: /Bewegung 31/ })).toBeVisible();
		expect(await page.locator('main').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
		await page.screenshot({ path: test.info().outputPath('catalog-' + width + '.png') });
	}
	await page.getByRole('link', { name: /Bewegung 31/ }).click();
	await expect(page.getByText('Für die Vollwiedergabe', { exact: false })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Wiedergabe starten' })).toHaveCount(0);
	await expect(page.locator('video')).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Mein Zugang' })).toBeVisible();
	await page.evaluate(() => {
		location.hash = location.hash.replace(/[^/]+$/u, '018dd182-0f11-711c-85b3-000000000135');
	});
	await expect(page.getByRole('heading', { name: /Bewegung 35/ })).toBeVisible();
	await expect(page.getByRole('heading', { name: /Bewegung 31/ })).toHaveCount(0);
});

test(
	'shows CHF terms and contents without starting checkout for an unapproved offer',
	{ tag: '@media' },
	async ({ page }) => {
		const tenant = '018dd182-0f11-711c-85b3-f91c47230101',
			scope = 'physio';
		let payments = 0;
		page.on('request', (r) => {
			if (r.url().endsWith('/checkout')) payments++;
		});
		await page.addInitScript(
			({ tenant, scope }) => {
				const offer = {
					id: '018dd182-0f11-711c-85b3-f91c47230102',
					versionId: '018dd182-0f11-711c-85b3-f91c47230103',
					title: 'Bewegungspaket',
					terms: 'Kündbar zum Ende der Laufzeit.',
					amountRappen: 1290,
					unit: 'month',
					units: 1,
					seller: 'Beispielpraxis',
					startsAt: null,
					endsAt: null,
					checkoutReady: false,
					items: [{ id: '018dd182-0f11-711c-85b3-f91c47230104', kind: 'video', title: 'Bewegung A' }],
				};
				localStorage.setItem(
					'clinks.demo.public-media.v1',
					JSON.stringify({
						[tenant + '/' + scope]: {
							practice: 'Test',
							name: 'Bibliothek',
							sales: true,
							bookingUrl: null,
							entries: [],
							categories: [],
							languages: [],
							offers: [offer],
						},
					}),
				);
			},
			{ tenant, scope },
		);
		await page.goto('/#/library/' + tenant + '/' + scope);
		await page.getByRole('link', { name: 'Pakete und Abos' }).click();
		await expect(page.getByText('Bewegungspaket', { exact: true })).toBeVisible();
		await expect(page.getByText(/CHF.*12.90/)).toContainText('Monatlich wiederkehrend');
		await expect(page.getByText('Kündbar zum Ende der Laufzeit.')).toBeVisible();
		await expect(page.getByText('Bewegung A', { exact: true })).toBeVisible();
		await expect(page.getByText('Online-Kauf zurzeit nicht verfügbar.')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Zahlungspflichtig bestellen' })).toHaveCount(0);
		expect(payments).toBe(0);
	},
);
