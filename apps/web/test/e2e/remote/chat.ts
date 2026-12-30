import { password } from '../remote-access.ts';
import { acceptInvitation } from '../remote-sync.ts';
import { newId } from '@clinks/domain/ids';
import { expect } from '@playwright/test';
import { practiceInvitation } from './practice.ts';
import { test } from './devices.ts';

export function chatTests() {
	test(
		'pages through team chat and returns to the latest messages on desktop and phone',
		{ tag: '@shell' },
		async ({ page }) => {
			const email = `chat-${newId<string>()}@example.ch`;
			await acceptInvitation(page, await practiceInvitation(email, 'Team Bern'), password);
			const entries = Array.from({ length: 101 }, (_, index) => ({
				id: newId<string>(),
				body: `Mitteilung ${index + 1} · ${'W'.repeat(80)}`,
				recipientId: null,
				appointmentId: null,
				read: true,
				author: 'Elisabeth Muster-Blumenstein',
				authorId: newId<string>(),
				createdAt: new Date().toISOString(),
			}));
			await page.route('**/team/messages*', (route) => {
				const before = new URL(route.request().url()).searchParams.get('beforeId');
				return route.fulfill({ json: before === entries[99].id ? entries.slice(100) : entries.slice(0, 100) });
			});
			await page.goto('/#/notifications');
			await page.getByText('Teamchat', { exact: true }).click();
			for (const width of [1440, 390, 320]) {
				await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
				await expect(page.getByText(entries[0].body)).toBeVisible();
				const older = page.getByRole('button', { name: 'Ältere Nachrichten' });
				await older.click();
				await expect(page.getByText(entries[100].body)).toBeVisible();
				await expect(older).toHaveCount(0);
				const latest = page.getByRole('button', { name: 'Neueste Nachrichten' });
				expect(
					await latest.evaluate(
						(el) =>
							el.getBoundingClientRect().right <= el.closest('details')!.getBoundingClientRect().right &&
							document.documentElement.scrollWidth <= innerWidth,
					),
				).toBe(true);
				await latest.click();
				await expect(page.getByText(entries[0].body)).toBeVisible();
			}
		},
	);
}
