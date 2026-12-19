import { expect, type Page } from '@playwright/test';
import { signIn } from './helpers.ts';

/** One synthetic record with distinct landline, mobile and insurance numbers. */
export async function copyRecord(page: Page, area: 'spitex' | 'physio') {
	await signIn(page);
	if (area === 'spitex') {
		await page.getByRole('button', { name: 'Arbeitsbereich' }).click();
		await page.getByRole('menuitem', { name: 'Stille Spitex Seeland' }).click();
		await expect(page.getByText('Stille Spitex Seeland').first()).toBeVisible();
	}
	const id = await page.evaluate((area) => {
		const key = 'clinks.workspace.database.v2';
		const db = JSON.parse(localStorage.getItem(key)!);
		const facet = area === 'physio' ? db.patientFacets[0] : db.clientFacets[0];
		facet.insuranceNumber = 'TEST-1234';
		const points = db.partyContactPoints.filter((point: { partyId: string }) => point.partyId === facet.partyId);
		const phone = points.find((point: { channel: string }) => point.channel === 'phone');
		phone.value = '+41325550101';
		points.find((point: { channel: string }) => point.channel === 'email').value = 'test@example.ch';
		db.partyContactPoints.push({
			...phone,
			id: '019e0c44-1890-7262-825c-8e2c6bbdfabc',
			channel: 'mobile',
			value: '+41795550202',
		});
		localStorage.setItem(key, JSON.stringify(db));
		return facet.partyId as string;
	}, area);
	const path = area === 'physio' ? 'physio' : 'spitex/clients';
	await page.goto('about:blank');
	await page.goto('/#/' + path + '/' + id);
	const insurance = page.getByRole('button', { name: /^Versicherung( |$)/ }).first();
	await expect(insurance).toBeVisible();
	if ((await insurance.getAttribute('aria-expanded')) === 'false') await insurance.click();
	await expect(page.getByText('TEST-1234', { exact: true }).first()).toBeVisible();
	return id;
}
