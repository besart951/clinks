import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.use({ timezoneId: 'Europe/Zurich' });
test.skip(!!process.env.VITE_API_URL, 'Uses synthetic visits on the demo.');
const tag = ['@spitex', '@time'];

async function report(page: Page) {
	await page.getByRole('button', { name: 'Weitere Optionen', exact: true }).filter({ visible: true }).click();
	await page.getByRole('menuitem', { name: 'Drucken / Exportieren' }).click();
	return page.getByRole('dialog', { name: 'Drucken / Exportieren' });
}
async function workbook(page: Page) {
	const file = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Excel herunterladen' }).click();
	return (await readFile(await (await file).path())).toString('utf8');
}

for (const width of [1440, 390])
	test('compares selected visits per person at ' + width, { tag }, async ({ page }) => {
		await signIn(page);
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
		await page.setViewportSize({ width, height: 844 });
		await page.goto('/#/calendar?view=team&date=2026-11-25');
		const dialog = await report(page);
		await dialog.getByRole('radio', { name: /^Stundenauswertung/ }).click();
		await dialog.getByRole('button', { name: 'Woche', exact: true }).click();
		const all = dialog.getByRole('checkbox', { name: /Alle Mitarbeitenden/ });
		await all.click();
		await expect(dialog.getByRole('button', { name: 'Excel herunterladen' })).toBeDisabled();
		const member = (name: string) => dialog.getByRole('checkbox', { name });
		await member('Fatma Yilmaz').press('Space');
		await expect(dialog.getByText(/1 von \d+ ausgewählt/)).toBeVisible();
		const one = await workbook(page);
		expect(one).toContain('Vergleich pro Person');
		expect(one).toContain('Geplante Minuten');
		expect(one).toContain('Fatma Yilmaz');
		expect(one).not.toMatch(/Daniel Moser|>Offen<|<f>/);
		await member('Daniel Moser').click();
		const team = await workbook(page);
		expect(team).toContain('autoFilter ref="A1:E3"');
		expect(team).toContain('Daniel Moser');
		expect(team).not.toMatch(/>Offen<|Ruth Gerber/);
		await all.click();
		const everyone = await workbook(page);
		expect(everyone).toContain('>Offen<');
		await dialog.getByRole('radio', { name: /^Einsatzplan für Klienten/ }).click();
		const clients = await workbook(page);
		expect(clients).not.toMatch(/>Notiz|Fatma Yilmaz/);
	});

test('only lists released visits in the personal workbook', { tag }, async ({ page }) => {
	const email = 'daniel.moser@spitex-seeland.ch';
	await signIn(page, email);
	await page.evaluate((email) => {
		const key = 'clinks.workspace.database.v2';
		const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
		const me = db.users.find((u) => u.email === email)!;
		const staff = db.appointments.filter((v) => v.kind === 'spitex' && v.partyId);
		const own = staff.find((v) => v.assigneeId === me.id)!;
		const other = staff.find((v) => v.assigneeId && v.assigneeId !== me.id)!;
		db.appointments = ['=1+1', 'FremderEinsatz', 'Unveröffentlicht', 'TerminAbgesagt'].map((notes, i) => {
			const day = i === 2 ? '30' : '16';
			return {
				...own,
				id: staff[i].id,
				assigneeId: i === 1 ? other.assigneeId : me.id,
				notes,
				status: i === 3 ? 'cancelled' : 'planned',
				start: '2026-11-' + day + 'T08:00:00Z',
				end: '2026-11-' + day + 'T09:30:00Z',
			};
		});
		localStorage.setItem(key, JSON.stringify(db));
	}, email);
	await page.reload();
	await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/#/calendar?view=list&mine=1&unit=day&date=2026-11-16');
	const dialog = await report(page);
	await expect(dialog.getByRole('checkbox')).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Monat', exact: true }).click();
	const content = await workbook(page);
	expect(content).toContain('Vergleich pro Person');
	expect(content).toContain('>Daniel Moser<');
	expect(content).toContain('>=1+1</t>');
	expect(content).toContain('<c r="E2"><v>90</v></c>');
	expect(content).toContain('<c r="D2"><v>1</v></c>');
	expect(content).not.toMatch(/FremderEinsatz|Unveröffentlicht|TerminAbgesagt|>Entwurf<|<f>/);
});
