import { api } from '../remote-http.ts';
import { signInOnDevice } from '../remote-access.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { physiotherapyTenant } from './practice.ts';
import { test } from './devices.ts';

export function mediaTests() {
	test(
		'a practice saves its media configuration through the browser and real API',
		{ tag: ['@media', '@settings'] },
		async ({ page }) => {
			const email = 'media-settings-' + newId<string>() + '@example.ch';
			const token = await physiotherapyTenant(email, 'Medienpraxis');
			await signInOnDevice(page, email);
			await page.goto('/#/settings/media');
			await page.getByRole('switch', { name: 'Öffentlicher Katalog' }).check();
			await page.getByLabel('Name der Bibliothek').fill('Physio Zuhause');
			await page.getByLabel('Name der Bibliothek').press('Enter');
			await expect(page.getByText('Name der Bibliothek gespeichert')).toBeVisible();
			const result = await api<{ displayName: string; publicCatalog: boolean }>('GET', '/media/physio/settings', {
				token,
			});
			expect(result).toMatchObject({ displayName: 'Physio Zuhause', publicCatalog: true });
		},
	);

	test(
		'a practice can save an editorial draft from its patient workspace',
		{ tag: ['@media', '@physio'] },
		async ({ page }) => {
			const email = 'media-playlist-' + newId<string>() + '@example.ch';
			const token = await physiotherapyTenant(email, 'Videoredaktion');
			await signInOnDevice(page, email);
			await page.getByRole('link', { name: 'Medien', exact: true }).first().click();
			await page.getByRole('button', { name: 'Neue Playlist' }).click();
			await page.locator('#playlist-title').fill('Synthetische Testfolge');
			await page.getByRole('button', { name: 'Playlist anlegen' }).click();
			await expect(page.getByText('Entwurf gespeichert').first()).toBeVisible();
			const { records } = await api<{ records: { title: string; currentVersionId: string | null }[] }>(
				'GET',
				'/media/physio/editorial',
				{ token },
			);
			expect(records).toContainEqual(
				expect.objectContaining({ title: 'Synthetische Testfolge', currentVersionId: null }),
			);
		},
	);
}
