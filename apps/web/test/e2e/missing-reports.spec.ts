import { expect, test } from '@playwright/test';
import { signIn } from './helpers.ts';

test.skip(!!process.env.VITE_API_URL, 'Uses synthetic visits and an unlinked report in the demo.');
test.use({ timezoneId: 'America/New_York' });

test(
	'links the report to only one of two visits, preserves old notes and protects the draft',
	{ tag: '@spitex' },
	async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
		await page.goto('/#/spitex/services');
		const gaps = page.locator('details').filter({ hasText: 'Einsätze ohne Pflegebericht' });
		const summary = gaps.locator('summary');
		await expect(summary).toBeVisible();
		const expected = await page.evaluate(() => {
			const key = 'clinks.workspace.database.v2';
			const db = JSON.parse(localStorage.getItem(key)!);
			const { id } = db.tenants.find((t: { name: string }) => t.name === 'Stille Spitex Seeland');
			const [a, b, c] = db.appointments.filter(
				(v: { tenantId: string; kind: string; partyId: string; assigneeId: string }) =>
					v.tenantId === id && v.kind === 'spitex' && v.partyId && v.assigneeId,
			);
			const note = db.notes.find((n: { tenantId: string }) => n.tenantId === id);
			note.partyId = a.partyId;
			note.date = '2026-11-01';
			note.appointmentId = null;
			db.notes = [note];
			db.appointments = [a, b, c].map((v, i) => ({
				...v,
				kind: 'spitex',
				service: 'basic_care',
				partyId: a.partyId,
				status: i === 2 ? 'cancelled' : 'done',
				start: ['2026-10-31T23:10:00Z', '2026-11-01T10:00:00Z', '2026-11-01T14:00:00Z'][i],
				end: ['2026-10-31T23:55:00Z', '2026-11-01T10:45:00Z', '2026-11-01T14:45:00Z'][i],
			}));
			localStorage.setItem(key, JSON.stringify(db));
			return { id: a.id, partyId: a.partyId, note, tasks: db.tasks.length };
		});
		await page.reload();
		await page.setViewportSize({ width: 390, height: 844 });
		await expect(summary).toHaveText('Einsätze ohne Pflegebericht 2');
		await summary.press('Enter');
		const entries = gaps.getByRole('listitem');
		await expect(entries).toHaveCount(2);
		await expect(gaps.getByText('Zuordnung unklar')).toHaveCount(2);
		await expect(entries.first()).toContainText('00:10');
		await expect(entries.first()).toContainText('Zuständig');
		const services = page.locator('summary').filter({ hasText: 'Fehlende Leistungsnachweise' });
		const previous = await services.innerText();
		await entries.first().getByRole('button').click();
		const field = page.getByRole('textbox', { name: 'Pflegebericht' });
		const save = page.getByRole('button', { name: 'Bericht speichern' });
		await field.fill('   ');
		await save.click();
		await expect(field).toBeFocused();
		await expect(page.getByRole('dialog')).toContainText('Pflichtfeld');
		await field.fill('');
		await page.getByRole('button', { name: 'Textbaustein für Pflegebericht' }).click();
		await page.getByRole('menuitem', { name: 'Verlauf' }).click();
		await expect(field).toBeFocused();
		await page.keyboard.insertText('Befinden stabil.');
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog', { name: 'Änderungen verwerfen?' })).toBeVisible();
		await page.getByRole('button', { name: 'Abbrechen', exact: true }).click();
		await expect(field).toHaveValue('Verlauf – Befinden stabil.');
		await save.click();
		await expect(summary).toHaveText('Einsätze ohne Pflegebericht 1');
		await expect(summary).toBeFocused();
		await expect(entries.first()).toContainText('11:00');
		await expect(services).toHaveText(previous);
		await page.reload();
		await expect(summary).toHaveText('Einsätze ohne Pflegebericht 1');
		const saved = await page.evaluate(() => {
			const db = JSON.parse(localStorage.getItem('clinks.workspace.database.v2')!);
			return { notes: db.notes, tasks: db.tasks.length };
		});
		expect(saved.tasks).toEqual(expected.tasks);
		expect(saved.notes).toHaveLength(2);
		expect(saved.notes).toContainEqual(expected.note);
		expect(saved.notes).toContainEqual(
			expect.objectContaining({
				appointmentId: expected.id,
				partyId: expected.partyId,
				date: '2026-11-01',
				assessment: 'Verlauf – Befinden stabil.',
			}),
		);
		await page.getByRole('button', { name: 'Nächster Monat' }).click();
		await expect(summary).toHaveText('Einsätze ohne Pflegebericht 0');
	},
);
