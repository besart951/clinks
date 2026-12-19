import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { Snapshot } from '../../src/lib/data/database';
import { signIn } from './helpers.ts';

test.use({ timezoneId: 'Europe/Zurich' });
test.skip(!!process.env.VITE_API_URL, 'Uses a synthetic day in the demo workspace.');
const tag = ['@spitex', '@calendar'];
const staff = 'daniel.moser@spitex-seeland.ch';

async function openPlan(page: Page, own: boolean) {
	const more = own && page.viewportSize()!.width >= 768 ? 'Weitere Aktionen' : 'Weitere Optionen';
	await page.getByRole('button', { name: more, exact: true }).filter({ visible: true }).click();
	await page.getByRole('menuitem', { name: 'Drucken / Exportieren' }).click();
	const dialog = page.getByRole('dialog', { name: 'Drucken / Exportieren' });
	await expect(dialog.getByRole('radio', { name: /^Tourenplan/ })).toHaveAttribute('aria-checked', 'true');
	await expect(dialog.getByRole('button', { name: 'Tag', exact: true })).toHaveAttribute('aria-pressed', 'true');
	return dialog;
}

async function printDay(page: Page, day: string) {
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'PDF herunterladen' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toBe(`Tourenplan ${day}.pdf`);
	const path = await file.path();
	await test.info().attach(file.suggestedFilename(), { path, contentType: 'application/pdf' });
	const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const task = getDocument({ data: new Uint8Array(await readFile(path)) });
	try {
		const pdf = await task.promise;
		const pages: string[] = [];
		for (let i = 1; i <= pdf.numPages; i++) {
			const sheet = await pdf.getPage(i);
			const { width, height } = sheet.getViewport({ scale: 1 });
			expect(width).toBeCloseTo(842, 0);
			expect(height).toBeCloseTo(595, 0);
			const { items } = await sheet.getTextContent();
			const text = items.filter((item) => 'str' in item);
			expect(
				text.every(
					(item) =>
						item.transform[5] > 20 &&
						item.transform[5] < height &&
						item.transform[4] >= 0 &&
						item.transform[4] + item.width < width,
				),
			).toBe(true);
			pages.push(
				text
					.map((item) => item.str)
					.join(' ')
					.replace(/\s+/g, ' '),
			);
		}
		return pages;
	} finally {
		await task.destroy();
	}
}

for (const width of [1440, 390]) {
	test(
		`opens the selected team day and staff filter, discarding changes on Escape at ${width}`,
		{ tag },
		async ({ page }) => {
			await signIn(page);
			await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
			await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
			await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			await page.goto('/#/calendar?view=team&date=2026-11-30');
			await page.getByRole('button', { name: /^Mitarbeitende/ }).click();
			await page.getByRole('menuitemcheckbox', { name: 'Daniel Moser' }).click();
			await page.keyboard.press('Escape');
			const downloads: string[] = [];
			page.on('download', (file) => downloads.push(file.suggestedFilename()));
			const dialog = await openPlan(page, false);
			await expect(dialog.getByText('Montag, 30. November 2026')).toBeVisible();
			const daniel = dialog.getByRole('checkbox', { name: 'Daniel Moser' });
			await expect(daniel).not.toBeChecked();
			await expect(dialog.getByRole('checkbox', { name: 'Fatma Yilmaz' })).toBeChecked();
			await daniel.click();
			await dialog.getByRole('button', { name: 'Woche' }).click();
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			await openPlan(page, false);
			await expect(daniel).not.toBeChecked();
			expect(downloads).toEqual([]);
			const plan = (await printDay(page, '2026-11-30')).join(' ');
			expect(plan).toContain('Entwurf');
			expect(plan).toContain('Fatma Yilmaz');
			expect(plan).not.toContain('Daniel Moser');
		},
	);
}

test(
	'prints a long released tour in order without cancelled, foreign or unreleased visits',
	{ tag },
	async ({ page }) => {
		await signIn(page, staff);
		await page.evaluate((email) => {
			const key = 'clinks.workspace.database.v2';
			const db: Snapshot = JSON.parse(localStorage.getItem(key)!);
			const user = db.users.find((u) => u.email === email)!;
			const visits = db.appointments.filter((v) => v.kind === 'spitex' && v.partyId);
			const first = visits.find((v) => v.assigneeId === user.id)!;
			const other = visits.find((v) => v.assigneeId && v.assigneeId !== user.id)!;
			const stamp = (i: number) => new Date(Date.UTC(2026, 10, 16, 6, i * 15)).toISOString();
			db.appointments = visits
				.slice(0, 36)
				.map(({ id }, i) => ({
					...first,
					id,
					start: stamp(i),
					end: stamp(i + 1),
					status: 'planned' as const,
					service: 'basic_care' as const,
					title: 'Morgenpflege',
					arrivalWindow: null,
					notes:
						'Besuch' + String(i + 1).padStart(2, '0') + (i === 11 ? '\n' + 'Zeile\n'.repeat(90) + 'Notizende' : ''),
				}))
				.reverse();
			db.appointments.push(
				{ ...db.appointments[0], id: visits[36].id, status: 'cancelled', notes: 'Abgesagt' },
				{ ...db.appointments[0], id: visits[37].id, assigneeId: other.assigneeId, notes: 'FremdeTour' },
				{
					...db.appointments[0],
					id: visits[38].id,
					start: '2026-11-30T07:00:00Z',
					end: '2026-11-30T07:30:00Z',
					notes: 'Gesperrt',
				},
			);
			localStorage.setItem(key, JSON.stringify(db));
		}, staff);
		await page.reload();
		await expect(page.getByRole('link', { name: 'Meine Einsätze', exact: true }).first()).toBeVisible();
		await page.setViewportSize({ width: 390, height: 844 });
		const go = async (day: string) => {
			await page.goto('/#/calendar?view=list&mine=1&unit=day&date=' + day);
			const dialog = await openPlan(page, true);
			await expect(dialog.getByRole('checkbox')).toHaveCount(0);
			const pages = await printDay(page, day);
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			return pages;
		};
		const pages = await go('2026-11-16');
		expect(pages.length).toBeGreaterThan(3);
		for (const text of pages) {
			expect(text).toContain('Montag, 16. November 2026');
			expect(text).toContain('Daniel Moser');
		}
		const plan = pages.join(' ');
		expect(plan.match(/Besuch\d+/g)).toEqual(
			Array.from({ length: 36 }, (_, i) => 'Besuch' + String(i + 1).padStart(2, '0')),
		);
		expect(plan.match(/Zeile/g)).toHaveLength(90);
		expect(plan).toContain('Notizende');
		expect(plan).toMatch(/07:00\s*–\s*07:15/);
		expect(plan).toContain('Luca Egli');
		expect(plan).toContain('Hauptstrasse 78, 3250 Lyss');
		expect(plan).toContain('Grundpflege');
		expect(plan).toContain('Morgenpflege');
		expect(plan).toContain('Total 9:00');
		expect(plan).not.toMatch(/Abgesagt|FremdeTour|Gesperrt|Entwurf/);
		for (const day of ['2026-11-17', '2026-11-30']) {
			const [empty] = await go(day);
			expect(empty).toContain('Keine Einsätze in diesem Zeitraum');
			expect(empty).not.toMatch(/Gesperrt|Besuch\d+/);
		}
	},
);
