import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
import { suggestionFixture } from './suggestion-fixture.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses a synthetic Spitex team.');
const tag = ['@spitex', '@calendar'];
async function start(page: Page) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
}
for (const width of [1440, 390]) {
	test(
		'only assigns a deliberately chosen person at the original time at ' + width + 'px',
		{ tag },
		async ({ page }) => {
			await start(page);
			await page.setViewportSize({ width, height: 844 });
			const { trigger, dialog, state, free } = await suggestionFixture(page);
			const original = await state();
			const options = dialog.getByRole('radio');
			await expect(options).toHaveCount(2);
			await expect(options.first()).toHaveAccessibleName('Besi Morina');
			await expect(options.last()).toHaveAccessibleName('Fatma Yilmaz');
			await expect(options.last()).toHaveAccessibleDescription(/2:00/);
			await expect(dialog.getByRole('group', { name: 'Für den ganzen Einsatz frei' })).toHaveAccessibleDescription(
				/Fahrzeit und Qualifikation/,
			);
			await expect(dialog).not.toContainText('Privater Grund');
			const assign = dialog.getByRole('button', { name: 'Zuweisen' });
			await expect(assign).toBeDisabled();
			await expect(options.first()).toBeFocused();
			await page.keyboard.press('ArrowDown');
			await expect(options.last()).toBeChecked();
			await page.keyboard.press('Escape');
			await expect(trigger).toBeFocused();
			expect(await state()).toEqual(original);
			await trigger.click();
			await expect(assign).toBeDisabled();
			await options.last().check();
			await assign.click();
			await expect(dialog).toBeHidden();
			await expect(trigger).toHaveCount(0);
			expect(await state()).toEqual({ ...original, assigneeId: free, revision: 2 });
		},
	);
}
test(
	'keeps a busy reserve at the front, offers a way to check missing windows and hides suggestions without planning rights',
	{ tag },
	async ({ page }) => {
		await start(page);
		const { dialog, state } = await suggestionFixture(page, 'reserve');
		const original = await state();
		await expect(dialog).toContainText('Springer-Reserve');
		await expect(dialog).toContainText('Kein Vorschlag');
		await expect(dialog.getByRole('radio')).toHaveCount(0);
		await dialog.getByRole('button', { name: 'Springer-Reserve' }).click();
		const reserve = page.getByRole('dialog', { name: 'Springer-Reserve', exact: true });
		await expect(reserve).toContainText('Daniel Moser');
		await page.keyboard.press('Escape');
		await expect(reserve).toBeHidden();
		expect(await state()).toEqual(original);
		await suggestionFixture(page, 'empty');
		await dialog.getByRole('button', { name: 'Arbeitsfenster prüfen' }).click();
		const capacity = page.getByRole('dialog', { name: /Auslastung der Woche/ });
		await expect(capacity).toContainText('Arbeitsfenster ungeklärt');
		expect(await state()).toEqual(original);
		await suggestionFixture(page, 'restricted');
	},
);
test(
	'drops the choice when offline and checks the active booking holds on reload',
	{ tag },
	async ({ page, context }) => {
		await start(page);
		const { dialog, state } = await suggestionFixture(page, 'hold');
		const original = await state();
		const choice = dialog.getByRole('radio');
		await expect(dialog).toContainText('10:00');
		await expect(choice).toHaveCount(1);
		await expect(choice).toHaveAccessibleName('Fatma Yilmaz');
		await choice.check();
		await context.setOffline(true);
		await expect(dialog.getByRole('alert')).toContainText('online');
		await expect(dialog).toContainText('10:00');
		await expect(choice).toHaveCount(0);
		await context.setOffline(false);
		await dialog.getByRole('button', { name: 'Vorschläge neu laden' }).click();
		await expect(choice).toBeVisible();
		await expect(choice).not.toBeChecked();
		expect(await state()).toEqual(original);
	},
);

test.describe('while working in a different time zone', () => {
	test.use({ timezoneId: 'Europe/London' });
	test(
		'discards an answer started before a disconnect and keeps the visit in local office time',
		{ tag },
		async ({ page, context }) => {
			await start(page);
			const { trigger, dialog, state } = await suggestionFixture(page);
			const original = await state();
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			await page.evaluate(() =>
				localStorage.setItem(
					'clinks.workspace.network',
					JSON.stringify({
						minLatency: 700,
						maxLatency: 700,
						failureRate: 0,
						simulateOffline: false,
					}),
				),
			);
			await page.reload();
			await expect(trigger).toBeVisible({ timeout: 18000 });
			// Keep the request in flight throughout the network change, even on a slow runner.
			await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
			await trigger.press('Enter');
			await page.clock.runFor(100);
			await expect(dialog.getByRole('status')).toBeVisible();
			await expect(dialog).toContainText('10:00');
			await context.setOffline(true);
			await expect(dialog.getByRole('alert')).toContainText('online');
			await context.setOffline(false);
			await page.clock.runFor(1000);
			await expect(dialog.getByRole('radio')).toHaveCount(0);
			await expect(dialog).toContainText('10:00');
			await dialog.getByRole('button', { name: 'Vorschläge neu laden' }).press('Enter');
			await page.clock.runFor(1000);
			await expect(dialog.getByRole('radio')).toHaveCount(2);
			await expect(dialog.getByRole('button', { name: 'Zuweisen' })).toBeDisabled();
			expect(await state()).toEqual(original);
		},
	);
});
