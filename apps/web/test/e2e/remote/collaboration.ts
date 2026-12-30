import { signUpAndOnboard } from '../remote-access.ts';
import { expect, type Page } from '@playwright/test';
import { test } from './devices.ts';

export function collaborationTests() {
	test(
		'shows board presence and stores shared planning notes',
		{ tag: ['@collab', '@planner'] },
		async ({ page, openDevice }) => {
			test.skip(!process.env.VITE_COLLAB_URL, 'Requires the collaboration server');
			const email = `collab-${Date.now()}@example.ch`;
			await signUpAndOnboard(page, email, 'Collab Praxis');
			const other = await openDevice(email);
			const notes = (device: Page) => device.locator('summary').filter({ hasText: 'Gemeinsame Planungsnotizen' });
			const openBoard = async (device: Page) => {
				await device.goto('/#/planner');
				await notes(device).click();
			};
			await openBoard(page);
			await openBoard(other);
			await expect(other.getByText('Anwesend: 2')).toBeVisible();
			await page.locator('[contenteditable=true]').fill('Gemeinsamer Wochenplan');
			await expect(other.locator('[contenteditable=true]')).toHaveText('Gemeinsamer Wochenplan');
			// A same-document navigation can finish before the board has released its editor and connection.
			for (const device of [page, other]) {
				await device.goto('/#/dashboard');
				await expect(device.getByRole('heading', { level: 1, name: /Erika/ })).toBeVisible();
				await expect(notes(device)).toHaveCount(0);
			}
			await openBoard(other);
			await expect(other.locator('[contenteditable=true]')).toHaveText('Gemeinsamer Wochenplan');
		},
	);
}
