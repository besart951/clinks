import { expect, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

/** Seven patients share the search prefix. Four are currently covered, one expired, one future and one missing. */
export async function remainingPatients(page: Page) {
	await signIn(page);
	await page.goto('/#/physio');
	await expect(page.getByRole('region', { name: 'Patient:innen' })).toBeVisible();
	await page.evaluate(() => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const records = db.prescriptions.slice(0, 7);
		const ids = records.map((p: { partyId: string }) => p.partyId);
		const names = ['Aline', 'Bruno', 'Clara', 'David', 'Elena', 'Fabian', 'Greta'];
		const visits = db.appointments.filter((v: { kind: string }) => v.kind === 'physio');
		let i = 0;
		const appointments: typeof visits = [];
		for (const [index, partyId] of ids.entries()) {
			const party = db.parties.find((p: { id: string }) => p.id === partyId);
			party.displayName = names[index] + ' Seetest';
			const identity = db.partyPeople.find((p: { partyId: string }) => p.partyId === partyId);
			Object.assign(identity, { firstName: names[index], lastName: 'Seetest' });
			Object.assign(records[index], {
				issuedOn: index === 5 ? '2026-11-24' : '2026-11-01',
				validUntil: index === 4 ? '2026-11-22' : '2026-12-02',
				sessionsPrescribed: index < 4 ? 4 : 2,
			});
			const add = (day: number, status: string) => {
				const date = '2026-11-' + String(day).padStart(2, '0');
				appointments.push({
					...visits[i++],
					partyId,
					status,
					start: date + 'T10:00:00.000Z',
					end: date + 'T10:30:00.000Z',
				});
			};
			for (let day = 1; day <= 4 - index; day++) add(day, 'done');
			add(12, 'cancelled');
			if (index === 1) add(26, 'planned');
		}
		const future = {
			...records[6],
			partyId: ids[1],
			issuedOn: '2026-12-03',
			validUntil: '2027-01-31',
			sessionsPrescribed: 9,
		};
		db.prescriptions = [...records.slice(0, 6), future];
		db.appointments = appointments;
		localStorage.setItem(key, JSON.stringify(db));
	});
	await page.reload();
	await expect(page.getByRole('link', { name: 'Aline Seetest', exact: true })).toBeVisible();
}
