import { expect, test, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';
import type { Snapshot } from '../../src/lib/data/database';
import { layoutProblems } from './layout-probe.ts';

test.skip(!!process.env.VITE_API_URL, 'The worker is exercised with PostgreSQL. The browser uses its task projection.');
const tag = ['@planner', '@spitex'];
const title = 'Dokumentation ergänzen';

async function prepare(page: Page, width = 1440) {
	await signIn(page);
	await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
	await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	const fixture = await page.evaluate((title) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const tenant = db.tenants.find((t) => t.name === 'Stille Spitex Seeland')!;
		const user = db.users.find((u) => u.email === 'besi@stille.ch')!;
		const visit = db.appointments.find(
			(a) => a.tenantId === tenant.id && a.kind === 'spitex' && a.status === 'done' && a.partyId,
		)!;
		visit.assigneeId = user.id;
		visit.notes = 'Vertraulicher Verlauf';
		const task = db.tasks.find((t) => t.tenantId === tenant.id)!;
		Object.assign(task, {
			reportVisitId: visit.id,
			reportRecipientId: user.id,
			title,
			description: '',
			assigneeIds: [user.id],
			labels: [],
			checklist: [],
			partyId: null,
			status: 'todo',
			priority: 'medium',
			dueDate: '2026-11-10',
		});
		localStorage.setItem(key, JSON.stringify(db));
		return { task: task.id, visit: visit.id };
	}, title);
	// Start the board at its final width. The dashboard can also show the same task title.
	await page.goto('about:blank');
	await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
	await page.goto('/#/calendar?view=board&types=tasks');
	await expect(page.getByRole('region', { name: 'Zu erledigen' })).toBeVisible();
	return fixture;
}

for (const width of [1440, 390]) {
	test(`opens only the linked visit from a neutral report task at ${width}`, { tag }, async ({ page }) => {
		const fixture = await prepare(page, width);
		await page.getByText(title, { exact: true }).first().click();
		const dialog = page.getByRole('dialog', { name: 'Details' });
		const open = dialog.getByRole('button', { name: 'Zugehörigen Einsatz öffnen' });
		await expect(open).toBeVisible();
		await expect(dialog.getByText('Vertraulicher Verlauf')).toHaveCount(0);
		await expect(dialog.getByRole('textbox')).toHaveCount(0);
		await expect.poll(() => layoutProblems(page)).toEqual([]);
		const visit = page.getByRole('dialog', { name: 'Termin bearbeiten' });
		for (let attempt = 0; attempt < 2; attempt++) {
			if (attempt) await page.getByText(title, { exact: true }).first().click();
			await open.click();
			await expect(visit.locator('textarea').first()).toHaveValue('Vertraulicher Verlauf');
			await page.keyboard.press('Escape');
			await expect(visit).toBeHidden();
		}
		await page.goto('/#/planner/' + fixture.task);
		const link = page.getByRole('link', { name: 'Zugehörigen Einsatz öffnen' });
		await expect(link).toHaveAttribute('href', new RegExp('appointment=' + fixture.visit));
		await link.click();
		await expect(page).toHaveURL(new RegExp('appointment=' + fixture.visit));
		await expect(visit.locator('textarea').first()).toHaveValue('Vertraulicher Verlauf');
		await page.goto('/#/planner/' + fixture.task);
		const button = page.getByRole('button', { name: 'Erinnerung erledigen' });
		await button.click();
		await expect(page.getByText('«Dokumentation ergänzen» erledigt')).toBeVisible();
		await expect(button).toHaveCount(0);
	});
}

test('drops the protected visit link and the board card when the assignment is removed', { tag }, async ({ page }) => {
	const fixture = await prepare(page);
	await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
	await page.evaluate((id) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		db.appointments.find((a) => a.id === id)!.assigneeId = null;
		localStorage.setItem(key, JSON.stringify(db));
	}, fixture.visit);
	await page.reload();
	await expect(page.getByRole('region', { name: 'Zu erledigen' })).toBeVisible();
	await expect(page.getByText(title, { exact: true })).toHaveCount(0);
	await page.goto('/#/planner/' + fixture.task);
	await expect(page.getByRole('main')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Zugehörigen Einsatz öffnen' })).toHaveCount(0);
});
