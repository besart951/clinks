import { expect, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

/** Last week has a half-day, a break without work, an open clock and an approved colleague's gap. */
export async function gapWeek(page: Page, staff = false) {
	await signIn(page, staff ? 'daniel.moser@spitex-seeland.ch' : 'besi@stille.ch');
	await page.goto('/#/time');
	const previous = page.getByRole('button', { name: 'Vorherige Woche' });
	await expect(previous).toBeVisible();
	await page.evaluate((staff) => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const { id: tenantId } = db.tenants.find(
			(t: { name: string }) => t.name === (staff ? 'Stille Spitex Seeland' : 'Stille Physio'),
		);
		const { id: userId } = db.users.find(
			(u: { email: string }) => u.email === (staff ? 'daniel.moser@spitex-seeland.ch' : 'besi@stille.ch'),
		);
		const approved = db.workWeeks.find(
			(w: { tenantId: string; status: string }) => w.tenantId === tenantId && w.status === 'approved',
		);
		const half = db.workDays.find((d: { tenantId: string }) => d.tenantId === tenantId);
		Object.assign(half, { userId, date: '2026-11-17', kind: 'vacation', half: true });
		db.workBlocks = db.workBlocks.filter((block: { tenantId: string; userId: string; date: string; kind: string }) => {
			if (block.tenantId !== tenantId) return true;
			if (block.userId === approved.userId && block.date === '2026-11-19') return false;
			if (block.userId !== userId) return true;
			if (block.date === '2026-11-17') return false;
			return block.date !== '2026-11-18' || block.kind === 'break';
		});
		const friday = db.workBlocks.filter(
			(b: { tenantId: string; userId: string; date: string; kind: string }) =>
				b.userId === userId && b.tenantId === tenantId && b.date === '2026-11-20' && b.kind === 'work',
		);
		if (friday.length) friday.at(-1).endsAt = null;
		localStorage.setItem(key, JSON.stringify(db));
	}, staff);
	await page.reload();
	await previous.click();
	await expect(page.getByRole('button', { name: /^Di/ }).first()).toBeVisible();
}
